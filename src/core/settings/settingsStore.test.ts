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
