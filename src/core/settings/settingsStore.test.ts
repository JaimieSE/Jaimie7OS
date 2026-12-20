import * as db from '../persistence/db';
import { DEFAULT_SETTINGS } from './settings';
import { useSettingsStore } from './settingsStore';

beforeEach(() => {
  vi.restoreAllMocks();
  useSettingsStore.setState({ settings: DEFAULT_SETTINGS, storage: 'loading' });
});

describe('settings store', () => {
  it('saves to IndexedDB and loads it back', async () => {
    await useSettingsStore.getState().load();
    useSettingsStore.getState().update({ desktopPattern: 'weave', soundEnabled: false });
    await vi.waitFor(async () => expect(await db.readValue('settings')).toMatchObject({ desktopPattern: 'weave' }));

    useSettingsStore.setState({ settings: DEFAULT_SETTINGS, storage: 'loading' });
    await useSettingsStore.getState().load();
    expect(useSettingsStore.getState().settings).toMatchObject({ desktopPattern: 'weave', soundEnabled: false });
  });

  it('cleans malformed stored data on load', async () => {
    await db.writeValue('settings', { desktopPattern: '"><script>', menuBlinks: -1 });
    await useSettingsStore.getState().load();
    expect(useSettingsStore.getState().settings).toEqual(DEFAULT_SETTINGS);
  });

  it('loads settings saved by an older version, filling new fields with defaults', async () => {
    await db.writeValue('settings', { theme: 'system7-classic', desktopPattern: 'bricks', menuBlinks: 2, soundEnabled: false, iconPositions: {} });
    await useSettingsStore.getState().load();
    expect(useSettingsStore.getState().settings).toEqual({ ...DEFAULT_SETTINGS, desktopPattern: 'bricks', menuBlinks: 2, soundEnabled: false });
  });

  it('saves and reloads the customisation settings', async () => {
    await useSettingsStore.getState().load();
    useSettingsStore.getState().update({ iconSize: 'small', clockFormat: '24h', showSeconds: true, showClock: false });
    await vi.waitFor(async () => expect(await db.readValue('settings')).toMatchObject({ iconSize: 'small', showClock: false }));
    useSettingsStore.setState({ settings: DEFAULT_SETTINGS, storage: 'loading' });
    await useSettingsStore.getState().load();
    expect(useSettingsStore.getState().settings).toMatchObject({ iconSize: 'small', clockFormat: '24h', showSeconds: true, showClock: false });
  });

  it('falls back to defaults for invalid values passed to update', () => {
    useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, desktopPattern: 'grid' }, storage: 'ok' });
    useSettingsStore.getState().update({ iconSize: 'giant' as never, clockFormat: NaN as never, showSeconds: 'yes' as never, showClock: {} as never });
    expect(useSettingsStore.getState().settings).toEqual({ ...DEFAULT_SETTINGS, desktopPattern: 'grid' });
  });

  it('keeps working with defaults when storage cannot be read', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(db, 'readValue').mockRejectedValue(new Error('blocked'));
    await useSettingsStore.getState().load();
    expect(useSettingsStore.getState().storage).toBe('unavailable');
    useSettingsStore.getState().update({ desktopPattern: 'plain' });
    expect(useSettingsStore.getState().settings.desktopPattern).toBe('plain');
  });

  it('marks storage unavailable when a save fails, keeping the change in memory', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await useSettingsStore.getState().load();
    vi.spyOn(db, 'writeValue').mockRejectedValue(new Error('quota'));
    useSettingsStore.getState().update({ desktopPattern: 'diagonal' });
    await vi.waitFor(() => expect(useSettingsStore.getState().storage).toBe('unavailable'));
    expect(useSettingsStore.getState().settings.desktopPattern).toBe('diagonal');
  });
});
