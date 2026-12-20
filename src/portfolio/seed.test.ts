import { registerApps } from '../apps';
import { useFsStore } from '../core/filesystem/fsStore';
import { children, ROOT, type FsNode } from '../core/filesystem/tree';
import { useNotificationStore } from '../core/notifications/notificationStore';
import { db, readValue, writeValue } from '../core/persistence/db';
import { useWindowStore } from '../core/windows/windowStore';
import { findPortfolio, resetPortfolioStart, restorePortfolio, SEEDED_KEY, startPortfolio, WELCOME_KEY } from './seed';

registerApps();

const fs = () => useFsStore.getState();
const enc = (s: string) => new TextEncoder().encode(s);

/** A PNG header: signature and IHDR with the given size. Enough for format and size checks. */
function png(width: number, height: number) {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, width);
  new DataView(b.buffer).setUint32(20, height);
  return b;
}

const README = enc('Lite3\nA robot.\n');
const ABOUT = enc('About me.\n');
const IMAGE = png(20, 10);

function manifest(version = 'aaaaaaaaaaaaaaaa', overrides: Record<string, unknown> = {}) {
  return {
    version,
    items: [
      { path: ['About Me.txt'], kind: 'file', src: 'files/about-me.txt', size: ABOUT.length, format: 'text' },
      { path: ['Projects'], kind: 'folder' },
      { path: ['Projects', 'Lite3'], kind: 'folder' },
      { path: ['Projects', 'Lite3', 'Read Me.txt'], kind: 'file', src: 'files/projects/lite3/read-me.txt', size: README.length, format: 'text' },
      { path: ['Projects', 'Lite3', 'map.png'], kind: 'file', src: 'files/projects/lite3/map.png', size: IMAGE.length, format: 'png', ...overrides },
    ],
  };
}

/** A fake fetch serving `files` (path -> body) under /portfolio/; anything else is a 404. */
function fakeFetch(files: Record<string, Uint8Array | string | null>) {
  return vi.fn(async (url: string, init?: RequestInit) => {
    void init;
    const body = url.startsWith('/portfolio/') ? files[url.slice('/portfolio/'.length)] : undefined;
    if (body === undefined || body === null) return new Response('', { status: 404 });
    return new Response(body as BodyInit, { status: 200 });
  });
}

const site = (m: unknown = manifest(), extra: Record<string, Uint8Array | string | null> = {}) =>
  fakeFetch({
    'manifest.json': typeof m === 'string' ? m : JSON.stringify(m),
    'files/about-me.txt': ABOUT,
    'files/projects/lite3/read-me.txt': README,
    'files/projects/lite3/map.png': IMAGE,
    ...extra,
  });

const named = (parentId: string, name: string): FsNode | undefined => children(fs().tree, parentId).find((n) => n.name === name);
const notices = () => useNotificationStore.getState().notices.map((n) => n.message);
const welcomeWindows = () => useWindowStore.getState().windows.filter((w) => w.appId === 'welcome');
const rootNames = () => children(fs().tree, ROOT).map((n) => n.name);

/** A fresh page load: the start-up guard is reset, windows are closed. */
function reload() {
  resetPortfolioStart();
  useWindowStore.setState({ windows: [], nextZ: 1, nextId: 1 });
}

beforeEach(async () => {
  await Promise.all([db.kv.clear(), db.nodes.clear(), db.contents.clear()]);
  useFsStore.setState({ tree: {}, status: 'loading' });
  await fs().load();
  useNotificationStore.getState().clear();
  reload();
});

describe('portfolio start-up', () => {
  it('copies the portfolio into Seven HD, opens Welcome and remembers both', async () => {
    const fetchFn = site();
    await startPortfolio(fetchFn);
    const portfolio = findPortfolio()!;
    expect(portfolio.name).toBe('Portfolio');
    expect(children(fs().tree, portfolio.id).map((n) => n.name)).toEqual(['Projects', 'About Me.txt']);
    const lite3 = named(named(portfolio.id, 'Projects')!.id, 'Lite3')!;
    const readMe = named(lite3.id, 'Read Me.txt')!;
    expect(readMe.format).toBe('text');
    expect(new TextDecoder().decode(await fs().readFile(readMe.id))).toBe('Lite3\nA robot.\n');
    expect(named(lite3.id, 'map.png')!.format).toBe('png');
    expect(welcomeWindows()).toHaveLength(1);
    expect(await readValue(SEEDED_KEY)).toBe('aaaaaaaaaaaaaaaa');
    expect(await readValue(WELCOME_KEY)).toBe(true);
    expect(notices()).toEqual([]);
    // Same-origin requests only, under the base path.
    for (const [url, init] of fetchFn.mock.calls as unknown as [string, RequestInit][]) {
      expect(url.startsWith('/portfolio/')).toBe(true);
      expect(init).toMatchObject({ credentials: 'same-origin', redirect: 'error' });
    }
  });

  it('runs once per page load', async () => {
    const fetchFn = site();
    await Promise.all([startPortfolio(fetchFn), startPortfolio(fetchFn)]);
    await startPortfolio(fetchFn);
    expect(fetchFn.mock.calls.filter(([url]) => url.endsWith('manifest.json'))).toHaveLength(1);
    expect(rootNames().filter((n) => n.startsWith('Portfolio'))).toEqual(['Portfolio']);
    expect(welcomeWindows()).toHaveLength(1);
  });

  it('does nothing more on the next visit with the same version', async () => {
    await startPortfolio(site());
    reload();
    const fetchFn = site();
    await startPortfolio(fetchFn);
    expect(fetchFn).toHaveBeenCalledTimes(1); // the manifest only
    expect(welcomeWindows()).toHaveLength(0);
    expect(rootNames().filter((n) => n.startsWith('Portfolio'))).toEqual(['Portfolio']);
  });

  it('leaves an existing Portfolio folder alone', async () => {
    const mine = await fs().createFolder(ROOT, 'portfolio');
    await fs().addFile(mine, 'notes.txt', enc('mine'));
    const fetchFn = site();
    await startPortfolio(fetchFn);
    expect(children(fs().tree, mine).map((n) => n.name)).toEqual(['notes.txt']);
    expect(rootNames().filter((n) => n.toLowerCase().startsWith('portfolio'))).toEqual(['portfolio']);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(await readValue(SEEDED_KEY)).toBe('aaaaaaaaaaaaaaaa');
    expect(notices()).toEqual([]);
  });

  it('says when a newer portfolio is available, without touching the old copy', async () => {
    await startPortfolio(site());
    const before = fs().tree;
    reload();
    await startPortfolio(site(manifest('bbbbbbbbbbbbbbbb')));
    expect(fs().tree).toBe(before);
    expect(notices()).toEqual(['There\'s a newer portfolio.']);
    expect(await readValue(SEEDED_KEY)).toBe('bbbbbbbbbbbbbbbb');
  });

  it('copies a new version if the visitor threw the old copy away', async () => {
    await startPortfolio(site());
    await fs().trash(findPortfolio()!.id);
    reload();
    await startPortfolio(site());
    expect(findPortfolio()).toBeUndefined(); // same version: respected
    reload();
    await startPortfolio(site(manifest('bbbbbbbbbbbbbbbb')));
    expect(findPortfolio()).toBeDefined();
  });

  it.each([
    ['offline', vi.fn(async () => { throw new TypeError('Failed to fetch'); })],
    ['no portfolio on this site', fakeFetch({})],
    ['an empty answer', vi.fn(async () => new Response(null, { status: 204 }))],
  ])('skips quietly when %s', async (_label, fetchFn) => {
    await startPortfolio(fetchFn);
    expect(findPortfolio()).toBeUndefined();
    expect(welcomeWindows()).toHaveLength(0);
    expect(notices()).toEqual([]);
    expect(await readValue(SEEDED_KEY)).toBeUndefined();
  });

  it.each([
    ['a malformed list', site('{ not json')],
    ['a hostile list', site({ version: 'aaaaaaaaaaaaaaaa', items: [{ path: ['..'], kind: 'folder' }] })],
  ])('notifies and changes nothing for %s', async (_label, fetchFn) => {
    const before = fs().tree;
    await startPortfolio(fetchFn);
    expect(fs().tree).toBe(before);
    expect(notices()).toEqual(['The portfolio couldn\'t be copied to Seven HD.']);
  });

  it.each([
    ['is missing', null],
    ['has the wrong size', png(20, 10).slice(0, 30)],
    ['is not the format listed', enc('x'.repeat(IMAGE.length))],
    ['is too big to open', png(5000, 5000)],
  ])('copies nothing and notifies when a file %s', async (_label, body) => {
    const before = fs().tree;
    await startPortfolio(site(manifest(), { 'files/projects/lite3/map.png': body }));
    expect(fs().tree).toBe(before);
    expect(findPortfolio()).toBeUndefined();
    expect(notices()).toEqual(['The portfolio couldn\'t be copied to Seven HD.']);
    expect(await readValue(SEEDED_KEY)).toBeUndefined();
  });

  it('opens Welcome only on the first visit, even if copying failed', async () => {
    await writeValue(WELCOME_KEY, true);
    await startPortfolio(site());
    expect(welcomeWindows()).toHaveLength(0);
    expect(findPortfolio()).toBeDefined();
  });
});

describe('Restore Portfolio', () => {
  it('adds a fresh copy beside the existing one and opens it', async () => {
    await startPortfolio(site());
    await fs().rename(named(findPortfolio()!.id, 'About Me.txt')!.id, 'Edited.txt');
    await restorePortfolio(site());
    expect(rootNames()).toContain('Portfolio 2');
    const copy = named(ROOT, 'Portfolio 2')!;
    expect(children(fs().tree, copy.id).map((n) => n.name)).toEqual(['Projects', 'About Me.txt']);
    expect(named(findPortfolio()!.id, 'Edited.txt')).toBeDefined();
    expect(useWindowStore.getState().windows.some((w) => w.appId === 'finder' && w.data.folderId === copy.id)).toBe(true);
    expect(notices()).toContain('Portfolio restored.');
  });

  it('says so when the portfolio can\'t be reached', async () => {
    await expect(restorePortfolio(vi.fn(async () => { throw new TypeError('offline'); }))).rejects.toThrow('can\'t be reached');
  });
});
