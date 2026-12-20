import { PATTERN_IDS, type PatternId } from '../../themes/system7-classic/patterns';

export type ThemeId = 'system7-classic';
export type IconPositions = Record<string, { x: number; y: number }>;

export interface Settings {
  theme: ThemeId;
  desktopPattern: PatternId;
  /** How many times a chosen menu item flashes, 0 to 3, as in System 7's General Controls. */
  menuBlinks: number;
  soundEnabled: boolean;
  iconPositions: IconPositions;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system7-classic',
  desktopPattern: 'gray',
  menuBlinks: 1,
  soundEnabled: true,
  iconPositions: {},
};

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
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
    theme: DEFAULT_SETTINGS.theme,
    desktopPattern: PATTERN_IDS.includes(s.desktopPattern as PatternId) ? (s.desktopPattern as PatternId) : DEFAULT_SETTINGS.desktopPattern,
    menuBlinks: Number.isInteger(s.menuBlinks) && (s.menuBlinks as number) >= 0 && (s.menuBlinks as number) <= 3 ? (s.menuBlinks as number) : DEFAULT_SETTINGS.menuBlinks,
    soundEnabled: typeof s.soundEnabled === 'boolean' ? s.soundEnabled : DEFAULT_SETTINGS.soundEnabled,
    iconPositions,
  };
}
