import type { WindowData } from '../../core/applications/types';
import { readFileId } from '../ImageViewer/viewerState';

export { fileProblem } from '../ImageViewer/viewerState';

/** Music Player window data, checked: a bad `fileId` becomes null. */
export function playerState(data: WindowData): { fileId: string | null } {
  return { fileId: readFileId(data) };
}

/** Seconds as m:ss, e.g. 75.9 -> "1:15". Unknown, negative or infinite times show as 0:00. */
export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/** A finite, non-negative duration, or 0 if the browser doesn't know it (NaN) or it is unbounded (Infinity). */
export function knownDuration(d: number): number {
  return Number.isFinite(d) && d > 0 ? d : 0;
}

/** Keeps a slider value within [min, max]; anything that isn't a finite number becomes min. */
export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}
