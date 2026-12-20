import type { AppManifest } from './types';
import { createRegistry } from './registry';

const app = (over: Partial<AppManifest> = {}): AppManifest => ({
  id: 'demo', name: 'Demo', version: '1.0.0', icon: 'document', description: 'Test app',
  component: () => null, window: { width: 200, height: 150, minWidth: 100, minHeight: 80 }, ...over,
});

describe('app registry', () => {
  it('registers, finds and lists apps', () => {
    const r = createRegistry();
    r.register(app());
    expect(r.get('demo')?.name).toBe('Demo');
    expect(r.list()).toHaveLength(1);
  });

  it('returns undefined for unknown ids', () => {
    expect(createRegistry().get('nope')).toBeUndefined();
  });

  it.each(['', 'Upper', '1abc', '../x', 'a b', '<script>', 'x'.repeat(41)])('rejects invalid id %j', (id) => {
    expect(() => createRegistry().register(app({ id }))).toThrow(/Invalid app id/);
  });

  it('rejects duplicate ids', () => {
    const r = createRegistry();
    r.register(app());
    expect(() => r.register(app())).toThrow(/already registered/);
  });

  it('rejects a default size below the minimum', () => {
    expect(() => createRegistry().register(app({ window: { width: 50, height: 150, minWidth: 100, minHeight: 80 } }))).toThrow(/below minimum/);
  });
});

describe('forFile', () => {
  const r = createRegistry();
  r.register(app({ id: 'text', fileTypes: ['txt', 'md'] }));
  r.register(app({ id: 'viewer', fileTypes: ['png', 'jpg'] }));
  r.register(app({ id: 'plain' }));

  it.each([
    ['notes.txt', 'text'],
    ['README.MD', 'text'],
    ['Photo.PnG', 'viewer'],
    ['archive.tar.jpg', 'viewer'],
    ['a.b.txt', 'text'],
  ])('finds the app for %j', (name, id) => {
    expect(r.forFile(name)?.id).toBe(id);
  });

  it.each(['', 'README', '.txt', '.hidden', 'notes.', 'notes.exe', 'notes.txt.', 'txt', '..', '.'])('returns undefined for %j', (name) => {
    expect(r.forFile(name)).toBeUndefined();
  });

  it('returns undefined on an empty registry', () => {
    expect(createRegistry().forFile('a.txt')).toBeUndefined();
  });
});
