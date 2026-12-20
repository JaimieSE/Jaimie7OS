import { create } from 'zustand';

/** What the browser says about keeping SEVEN OS's data. */
export type Persistence = 'unknown' | 'persisted' | 'not-persisted' | 'unsupported';
export interface Usage { usage: number; quota: number }

/** The parts of `navigator.storage` used here; anything may be missing in older browsers. */
export type StorageApi = Partial<Pick<StorageManager, 'persist' | 'persisted' | 'estimate'>> | undefined;

const bytes = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

/** The browser's estimate, checked: both numbers finite and not negative, usage never above quota. Null when unknown. */
export async function readUsage(api: StorageApi): Promise<Usage | null> {
  if (typeof api?.estimate !== 'function') return null;
  try {
    const e: unknown = await api.estimate();
    const { usage, quota } = (e ?? {}) as Record<string, unknown>;
    if (!bytes(usage) || !bytes(quota) || quota === 0) return null;
    return { usage: Math.min(usage, quota), quota };
  } catch {
    return null;
  }
}

async function ask(fn: (() => Promise<boolean>) | undefined): Promise<Persistence> {
  if (typeof fn !== 'function') return 'unsupported';
  try {
    return (await fn()) === true ? 'persisted' : 'not-persisted';
  } catch {
    return 'not-persisted';
  }
}

/** Whether the browser already keeps the data. */
export const readPersistence = (api: StorageApi) => ask(api?.persisted?.bind(api));

/** Asks the browser to keep the data even when the disk fills up. Browsers may say no; some decide silently. */
export const requestPersistence = (api: StorageApi) => ask(api?.persist?.bind(api));

interface StorageStore {
  persistence: Persistence;
  usage: Usage | null;
  /** Reads the current state without asking for anything. */
  refresh: () => Promise<void>;
  /** Asks the browser to keep the data, then refreshes. */
  requestKeep: () => Promise<Persistence>;
}

const api = (): StorageApi => (typeof navigator === 'undefined' ? undefined : navigator.storage);

export const useStorageStore = create<StorageStore>()((set) => ({
  persistence: 'unknown',
  usage: null,
  refresh: async () => {
    const [persistence, usage] = await Promise.all([readPersistence(api()), readUsage(api())]);
    set({ persistence, usage });
  },
  requestKeep: async () => {
    const asked = await requestPersistence(api());
    const usage = await readUsage(api());
    set({ persistence: asked, usage });
    return asked;
  },
}));
