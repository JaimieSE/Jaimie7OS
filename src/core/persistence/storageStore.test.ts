import { readPersistence, readUsage, requestPersistence, useStorageStore, type StorageApi } from './storageStore';

const api = (over: Record<string, unknown>) => over as unknown as StorageApi;

describe('readUsage', () => {
  it('returns the estimate', async () => {
    await expect(readUsage(api({ estimate: async () => ({ usage: 1200, quota: 5000 }) }))).resolves.toEqual({ usage: 1200, quota: 5000 });
  });

  it('caps usage at the quota', async () => {
    await expect(readUsage(api({ estimate: async () => ({ usage: 9000, quota: 5000 }) }))).resolves.toEqual({ usage: 5000, quota: 5000 });
  });

  it.each([
    undefined,
    null,
    {},
    { usage: -1, quota: 10 },
    { usage: NaN, quota: 10 },
    { usage: 1, quota: Infinity },
    { usage: '1', quota: 10 },
    { usage: 1, quota: 0 },
  ])('is unknown for a bad estimate %j', async (estimate) => {
    await expect(readUsage(api({ estimate: async () => estimate }))).resolves.toBeNull();
  });

  it('is unknown without the API or when it fails', async () => {
    await expect(readUsage(undefined)).resolves.toBeNull();
    await expect(readUsage(api({}))).resolves.toBeNull();
    await expect(readUsage(api({ estimate: async () => { throw new Error('denied'); } }))).resolves.toBeNull();
  });
});

describe('persistence', () => {
  it('reports what the browser says', async () => {
    await expect(readPersistence(api({ persisted: async () => true }))).resolves.toBe('persisted');
    await expect(readPersistence(api({ persisted: async () => false }))).resolves.toBe('not-persisted');
    await expect(requestPersistence(api({ persist: async () => true }))).resolves.toBe('persisted');
    await expect(requestPersistence(api({ persist: async () => 'yes' }))).resolves.toBe('not-persisted');
  });

  it('copes with a missing or failing API', async () => {
    await expect(readPersistence(undefined)).resolves.toBe('unsupported');
    await expect(requestPersistence(api({}))).resolves.toBe('unsupported');
    await expect(requestPersistence(api({ persist: async () => { throw new Error('no'); } }))).resolves.toBe('not-persisted');
  });

  it('calls persist on the storage object itself', async () => {
    const storage = { granted: true, async persist(this: { granted: boolean }) { return this.granted; } };
    await expect(requestPersistence(api(storage))).resolves.toBe('persisted');
  });
});

describe('useStorageStore', () => {
  const original = Object.getOwnPropertyDescriptor(navigator, 'storage');
  afterEach(() => {
    if (original) Object.defineProperty(navigator, 'storage', original);
    else delete (navigator as unknown as Record<string, unknown>).storage;
    useStorageStore.setState({ persistence: 'unknown', usage: null });
  });

  it('asks to keep the data and reads the usage', async () => {
    const persist = vi.fn(async () => true);
    Object.defineProperty(navigator, 'storage', { configurable: true, value: { persist, persisted: async () => false, estimate: async () => ({ usage: 10, quota: 100 }) } });
    await useStorageStore.getState().refresh();
    expect(useStorageStore.getState()).toMatchObject({ persistence: 'not-persisted', usage: { usage: 10, quota: 100 } });
    await expect(useStorageStore.getState().requestKeep()).resolves.toBe('persisted');
    expect(persist).toHaveBeenCalledOnce();
    expect(useStorageStore.getState().persistence).toBe('persisted');
  });
});
