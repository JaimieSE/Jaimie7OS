import { registerServiceWorker } from './register';

describe('registerServiceWorker', () => {
  it('registers /sw.js for the whole site', async () => {
    const register = vi.fn().mockResolvedValue({});
    await expect(registerServiceWorker({ serviceWorker: { register } } as unknown as Navigator)).resolves.toBe(true);
    expect(register).toHaveBeenCalledWith('/sw.js', { scope: '/' });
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
