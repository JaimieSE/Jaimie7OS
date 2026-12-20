import { DEFAULT_SETTINGS, THEME_IDS, validateSettings } from './settings';

describe('validateSettings', () => {
  it.each([undefined, null, 42, 'x', [], { desktopPattern: 7 }])('falls back to defaults for %j', (raw) => {
    expect(validateSettings(raw)).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps valid fields and drops invalid ones', () => {
    const s = validateSettings({ desktopPattern: 'bricks', menuBlinks: 9, soundEnabled: 'yes', theme: 'evil' });
    expect(s).toEqual({ ...DEFAULT_SETTINGS, desktopPattern: 'bricks' });
  });

  it.each(THEME_IDS)('keeps the %s theme', (theme) => {
    expect(validateSettings({ theme }).theme).toBe(theme);
  });

  it.each(['', 'System7-Classic', 'aero ', '__proto__', 'constructor', 7, null, ['aero']])('falls back to System 7 classic for theme %j', (theme) => {
    expect(validateSettings({ theme }).theme).toBe('system7-classic');
  });

  it('keeps pets and dynamic wallpaper only as booleans, off by default', () => {
    expect(DEFAULT_SETTINGS.desktopPets).toBe(false);
    expect(DEFAULT_SETTINGS.dynamicWallpaper).toBe(false);
    expect(validateSettings({ desktopPets: true, dynamicWallpaper: true })).toMatchObject({ desktopPets: true, dynamicWallpaper: true });
    expect(validateSettings({ desktopPets: 'true', dynamicWallpaper: 1 })).toMatchObject({ desktopPets: false, dynamicWallpaper: false });
  });

  it('filters icon positions', () => {
    const s = validateSettings({
      iconPositions: {
        hd: { x: 10, y: 20 },
        '__proto__': { x: 1, y: 1 },
        '<img>': { x: 1, y: 1 },
        trash: { x: Infinity, y: 0 },
        about: { x: '5', y: 0 },
      },
    });
    expect(s.iconPositions).toEqual({ hd: { x: 10, y: 20 } });
  });
});

describe('validateSettings: customisation fields', () => {
  const HOSTILE = [undefined, null, NaN, Infinity, -Infinity, 0, 1, 1e308, -1, '', 'yes', 'true', 'LARGE', ' small', '<b>', [], ['small'], {}, { valueOf: () => 'small' }, new String('small'), JSON.parse('{"__proto__":"small"}')];

  it('keeps valid values', () => {
    const s = validateSettings({ iconSize: 'small', clockFormat: '24h', showSeconds: true, showClock: false });
    expect(s).toEqual({ ...DEFAULT_SETTINGS, iconSize: 'small', clockFormat: '24h', showSeconds: true, showClock: false });
    expect(validateSettings({ iconSize: 'large', clockFormat: '12h', showSeconds: false, showClock: true })).toEqual(DEFAULT_SETTINGS);
  });

  it.each(HOSTILE)('falls back per field for %s', (bad) => {
    const s = validateSettings({ iconSize: bad, clockFormat: bad, showSeconds: bad, showClock: bad, desktopPattern: 'waves' });
    expect(s).toEqual({ ...DEFAULT_SETTINGS, desktopPattern: 'waves' });
  });

  it('rejects inherited names and look-alikes', () => {
    for (const v of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', '12H', '24', 'medium', 'huge'])
      expect(validateSettings({ iconSize: v, clockFormat: v, desktopPattern: v })).toEqual(DEFAULT_SETTINGS);
  });

  it('ignores a hostile __proto__ key on the settings object', () => {
    const raw = JSON.parse('{"__proto__": {"iconSize": "small", "showClock": false}, "clockFormat": "24h"}');
    const s = validateSettings(raw);
    expect(s).toEqual({ ...DEFAULT_SETTINGS, clockFormat: '24h' });
    expect(Object.getPrototypeOf(s)).toBe(Object.prototype);
    expect(({} as Record<string, unknown>).iconSize).toBeUndefined();
  });

  it('keeps a valid field when its neighbours are invalid', () => {
    expect(validateSettings({ iconSize: 'small', clockFormat: 24, showSeconds: 1, showClock: 'no' })).toEqual({ ...DEFAULT_SETTINGS, iconSize: 'small' });
  });

  it('loads settings saved before these fields existed with the defaults', () => {
    const old = { theme: 'system7-classic', desktopPattern: 'bricks', menuBlinks: 2, soundEnabled: false, iconPositions: { hd: { x: 8, y: 28 } } };
    expect(validateSettings(old)).toEqual({ ...DEFAULT_SETTINGS, ...old });
  });

  it('accepts every new desktop pattern', () => {
    for (const id of ['dark', 'checks', 'spots', 'waves', 'grid', 'lines', 'lattice', 'confetti'])
      expect(validateSettings({ desktopPattern: id }).desktopPattern).toBe(id);
  });
});
