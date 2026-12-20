import { DEFAULT_SETTINGS, validateSettings } from './settings';

describe('validateSettings', () => {
  it.each([undefined, null, 42, 'x', [], { desktopPattern: 7 }])('falls back to defaults for %j', (raw) => {
    expect(validateSettings(raw)).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps valid fields and drops invalid ones', () => {
    const s = validateSettings({ desktopPattern: 'bricks', menuBlinks: 9, soundEnabled: 'yes', theme: 'evil' });
    expect(s).toEqual({ ...DEFAULT_SETTINGS, desktopPattern: 'bricks' });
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
