import { PATTERN_IDS, type PatternId } from '../../themes/system7-classic/patterns';

export type ThemeId = 'system7-classic' | 'seven-2000' | 'aero' | 'modern' | 'future';
/** System 7 classic first: it is the default and the fallback. */
export const THEME_IDS: readonly ThemeId[] = ['system7-classic', 'seven-2000', 'aero', 'modern', 'future'];
export const THEME_LABELS: Readonly<Record<ThemeId, string>> = {
  'system7-classic': 'System 7 Classic',
  'seven-2000': 'SEVEN OS 2000',
  aero: 'Aero',
  modern: 'Modern',
  future: 'Future',
};
export type IconPositions = Record<string, { x: number; y: number }>;
export type IconSize = 'large' | 'small';
export type ClockFormat = '12h' | '24h';
export const ICON_SIZES: readonly IconSize[] = ['large', 'small'];
export const CLOCK_FORMATS: readonly ClockFormat[] = ['12h', '24h'];

export interface Settings {
  theme: ThemeId;
  desktopPattern: PatternId;
  /** How many times a chosen menu item flashes, 0 to 3, as in System 7's General Controls. */
  menuBlinks: number;
  soundEnabled: boolean;
  iconPositions: IconPositions;
  /** Desktop and Finder icon view: 'large' is 32px icons, 'small' is 16px on a tighter grid. */
  iconSize: IconSize;
  clockFormat: ClockFormat;
  showSeconds: boolean;
  showClock: boolean;
  /** Desktop pets wander the desktop. Off by default; always still under prefers-reduced-motion. */
  desktopPets: boolean;
  /** The desktop changes with the time of day. Off by default; never animates under prefers-reduced-motion. */
  dynamicWallpaper: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system7-classic',
  desktopPattern: 'gray',
  menuBlinks: 1,
  soundEnabled: true,
  iconPositions: {},
  iconSize: 'large',
  clockFormat: '12h',
  showSeconds: false,
  showClock: true,
  desktopPets: false,
  dynamicWallpaper: false,
};

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const oneOf = <T extends string>(allowed: readonly T[], v: unknown, fallback: T): T =>
  typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
const isCoord = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 100_000;

/**
 * Stored data is untrusted (another tab, an old version or a person with devtools may have written it).
 * Keeps each valid field and falls back to the default for anything else.
 */
export function validateSettings(raw: unknown): Settings {
  const s = isObject(raw) ? raw : {};
  const iconPositions: IconPositions = {};
  if (isObject(s.iconPositions)) {
    for (const [id, pos] of Object.entries(s.iconPositions)) {
      if (/^[a-z][a-z0-9-]{0,39}$/.test(id) && isObject(pos) && isCoord(pos.x) && isCoord(pos.y)) {
        iconPositions[id] = { x: pos.x, y: pos.y };
      }
    }
  }
  return {
    theme: oneOf(THEME_IDS, s.theme, DEFAULT_SETTINGS.theme),
    desktopPattern: oneOf(PATTERN_IDS, s.desktopPattern, DEFAULT_SETTINGS.desktopPattern),
    menuBlinks: Number.isInteger(s.menuBlinks) && (s.menuBlinks as number) >= 0 && (s.menuBlinks as number) <= 3 ? (s.menuBlinks as number) : DEFAULT_SETTINGS.menuBlinks,
    soundEnabled: bool(s.soundEnabled, DEFAULT_SETTINGS.soundEnabled),
    iconPositions,
    iconSize: oneOf(ICON_SIZES, s.iconSize, DEFAULT_SETTINGS.iconSize),
    clockFormat: oneOf(CLOCK_FORMATS, s.clockFormat, DEFAULT_SETTINGS.clockFormat),
    showSeconds: bool(s.showSeconds, DEFAULT_SETTINGS.showSeconds),
    showClock: bool(s.showClock, DEFAULT_SETTINGS.showClock),
    desktopPets: bool(s.desktopPets, DEFAULT_SETTINGS.desktopPets),
    dynamicWallpaper: bool(s.dynamicWallpaper, DEFAULT_SETTINGS.dynamicWallpaper),
  };
}
