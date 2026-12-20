import type { WindowData } from '../applications/types';
import { validDesktop } from './desktops';
import type { Rect } from './geometry';

/**
 * The open windows, kept between visits so SEVEN OS reopens as it was left.
 * Stored as one JSON string. Everything read back is untrusted: `parseSession`
 * checks it all and drops what it can't use.
 */
export const SESSION_VERSION = 1;
/** At most this many windows come back. */
export const MAX_SESSION_WINDOWS = 40;
/** A window whose data is longer than this (as JSON) is not kept. */
export const MAX_WINDOW_DATA = 1024 * 1024;
/** The whole session, as JSON, is never longer than this. */
export const MAX_SESSION_LENGTH = 4 * 1024 * 1024;

export interface SavedWindow extends Rect {
  appId: string;
  /** Stacking order: higher is in front. */
  z: number;
  desktop: number;
  unzoomed: Rect | null;
  data: WindowData;
}

export interface Session {
  /** Back to front. */
  windows: SavedWindow[];
  currentDesktop: number;
}

interface WindowLike extends SavedWindow { id?: string }

const pick = (w: WindowLike): SavedWindow => ({
  appId: w.appId,
  x: w.x,
  y: w.y,
  width: w.width,
  height: w.height,
  z: w.z,
  desktop: w.desktop,
  unzoomed: w.unzoomed ? { x: w.unzoomed.x, y: w.unzoomed.y, width: w.unzoomed.width, height: w.unzoomed.height } : null,
  data: w.data,
});

/** JSON for one window, or null if it can't be stored (too big, or data that isn't JSON). */
function windowJson(w: SavedWindow): string | null {
  let data: string;
  try {
    data = JSON.stringify(w.data);
  } catch {
    return null;
  }
  if (typeof data !== 'string' || data.length > MAX_WINDOW_DATA) return null;
  return JSON.stringify(pick(w));
}

/**
 * The session as a JSON string, back to front. Windows `parseSession` would drop
 * (data too big or not JSON, past the count or total limit) are left out, front windows kept first.
 */
export function serializeSession(s: { windows: readonly WindowLike[]; currentDesktop: number }): string {
  const frontFirst = [...s.windows].sort((a, b) => b.z - a.z);
  const kept: string[] = [];
  let length = 100;
  for (const w of frontFirst) {
    if (kept.length >= MAX_SESSION_WINDOWS) break;
    const json = windowJson(w);
    if (json === null || length + json.length + 1 > MAX_SESSION_LENGTH) continue;
    kept.push(json);
    length += json.length + 1;
  }
  kept.reverse();
  return `{"version":${SESSION_VERSION},"currentDesktop":${validDesktop(s.currentDesktop)},"windows":[${kept.join(',')}]}`;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function readRect(v: unknown): Rect | null {
  if (!isObject(v)) return null;
  const { x, y, width, height } = v;
  return finite(x) && finite(y) && finite(width) && finite(height) ? { x, y, width, height } : null;
}

function readWindow(v: unknown, isKnownApp: (id: string) => boolean): SavedWindow | null {
  if (!isObject(v)) return null;
  const { appId, z, desktop, unzoomed, data } = v;
  if (typeof appId !== 'string' || !isKnownApp(appId)) return null;
  const rect = readRect(v);
  if (!rect || !finite(z) || !isObject(data)) return null;
  if (JSON.stringify(data).length > MAX_WINDOW_DATA) return null;
  return { appId, ...rect, z, desktop: validDesktop(desktop), unzoomed: readRect(unzoomed), data };
}

/** Drops `__proto__` keys so nothing read back can look like a prototype. */
const noProto = (key: string, value: unknown) => (key === '__proto__' ? undefined : value);

/**
 * A safe session from stored JSON, or null if there's nothing usable. Windows with an unknown
 * app, bad numbers, or data that isn't a plain object (or is too big) are dropped; desktops
 * are checked with `validDesktop`. Windows come back to front with z 1, 2, 3...
 */
export function parseSession(value: unknown, isKnownApp: (id: string) => boolean): Session | null {
  if (typeof value !== 'string' || value.length > MAX_SESSION_LENGTH) return null;
  let json: unknown;
  try {
    json = JSON.parse(value, noProto);
  } catch {
    return null;
  }
  if (!isObject(json) || json.version !== SESSION_VERSION || !Array.isArray(json.windows)) return null;
  const windows = json.windows
    .slice(0, MAX_SESSION_WINDOWS)
    .map((w) => readWindow(w, isKnownApp))
    .filter((w): w is SavedWindow => w !== null)
    .sort((a, b) => a.z - b.z)
    .map((w, i) => ({ ...w, z: i + 1 }));
  return { windows, currentDesktop: validDesktop(json.currentDesktop) };
}
