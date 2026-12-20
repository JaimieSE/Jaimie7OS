import { create } from 'zustand';
import { readValue, writeValue } from '../persistence/db';
import { DEFAULT_SETTINGS, validateSettings, type Settings } from './settings';

const KEY = 'settings';

interface SettingsStore {
  settings: Settings;
  /** 'unavailable' when the browser refuses IndexedDB (private mode, full disk, blocked storage). */
  storage: 'loading' | 'ok' | 'unavailable';
  load: () => Promise<void>;
  update: (patch: Partial<Settings>) => void;
}

export const useSettingsStore = create<SettingsStore>()((set, get) => ({
  settings: DEFAULT_SETTINGS,
  storage: 'loading',

  async load() {
    try {
      set({ settings: validateSettings(await readValue(KEY)), storage: 'ok' });
    } catch (err) {
      console.warn('SEVEN OS: settings storage unavailable, using defaults.', err);
      set({ storage: 'unavailable' });
    }
  },

  update(patch) {
    const settings = validateSettings({ ...get().settings, ...patch });
    set({ settings });
    if (get().storage === 'unavailable') return;
    writeValue(KEY, settings).catch((err) => {
      console.warn('SEVEN OS: could not save settings.', err);
      set({ storage: 'unavailable' });
    });
  },
}));
