import { registerServiceWorker } from './register';

describe('registerServiceWorker', () => {
  it('registers /sw.js for the whole site', async () => {
    const register = vi.fn().mockResolvedValue({});
    await expect(registerServiceWorker({ serviceWorker: { register } } as unknown as Navigator)).resolves.toBe(true);
    expect(register).toHaveBeenCalledWith('/sw.js', { scope: '/' });
  });

  it('registers the worker under the base path, scoped to it', async () => {
    const register = vi.fn().mockResolvedValue({});
    await expect(registerServiceWorker({ serviceWorker: { register } } as unknown as Navigator, '/Jaimie7OS/')).resolves.toBe(true);
    expect(register).toHaveBeenCalledWith('/Jaimie7OS/sw.js', { scope: '/Jaimie7OS/' });
  });

  it('does nothing where service workers are missing', async () => {
    await expect(registerServiceWorker(undefined)).resolves.toBe(false);
    await expect(registerServiceWorker({} as Navigator)).resolves.toBe(false);
  });

  it('swallows a failed registration, since SEVEN OS still works online', async () => {
    const register = vi.fn().mockRejectedValue(new Error('blocked'));
    await expect(registerServiceWorker({ serviceWorker: { register } } as unknown as Navigator)).resolves.toBe(false);
  });
});
