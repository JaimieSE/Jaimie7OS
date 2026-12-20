import { detectFormat, MAX_IMPORT_BYTES } from '../core/filesystem/content';
import { useFsStore } from '../core/filesystem/fsStore';
import { imageSizeProblem } from '../core/filesystem/imageInfo';
import { children, planAddFile, planCreateFolder, ROOT, uniqueName, type Change, type FsNode, type Tree } from '../core/filesystem/tree';
import { notify } from '../core/notifications/notificationStore';
import { readValue, writeValue } from '../core/persistence/db';
import { useWindowStore } from '../core/windows/windowStore';
import { ManifestError, parseManifest, type PortfolioFile, type PortfolioManifest } from './manifest';

/**
 * Copies the portfolio the site ships (public/portfolio/) into Seven HD, once per
 * browser and portfolio version, and opens the Welcome window on a first visit.
 * Everything fetched is checked before anything is written, and the copy is one
 * filesystem change: either the whole Portfolio folder appears or nothing does.
 */
export const PORTFOLIO_NAME = 'Portfolio';
export const SEEDED_KEY = 'portfolioSeeded';
export const WELCOME_KEY = 'welcomeShown';

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

/** A same-origin URL under the site's base path. */
export const portfolioUrl = (path: string) => `${import.meta.env.BASE_URL}portfolio/${path}`;
const REQUEST: RequestInit = { credentials: 'same-origin', redirect: 'error' };

/**
 * The checked manifest, or null when there's no portfolio to be had: offline, or this
 * site doesn't ship one (any answer but 200). Throws ManifestError if it is malformed.
 */
export async function fetchManifest(fetchFn: Fetch = fetch): Promise<PortfolioManifest | null> {
  let res: Response;
  try {
    res = await fetchFn(portfolioUrl('manifest.json'), REQUEST);
  } catch {
    return null;
  }
  if (res.status !== 200) return null;
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new ManifestError('The portfolio list is malformed.');
  }
  return parseManifest(json);
}

async function fetchFile(item: PortfolioFile, fetchFn: Fetch): Promise<Uint8Array<ArrayBuffer>> {
  const name = item.path[item.path.length - 1] ?? '';
  const fail = () => new ManifestError(`"${name}" couldn't be copied.`);
  let res: Response;
  try {
    res = await fetchFn(portfolioUrl(item.src), REQUEST);
  } catch {
    throw fail();
  }
  const length = Number(res.headers.get('content-length') ?? 0);
  if (res.status !== 200 || length > MAX_IMPORT_BYTES) throw fail();
  const bytes = new Uint8Array(await res.arrayBuffer());
  // The bytes must be what the list says: the same size, and a format detected from the content.
  if (bytes.length !== item.size || bytes.length > MAX_IMPORT_BYTES || detectFormat(bytes) !== item.format) throw fail();
  if (item.format !== 'text' && item.format !== 'mp4' && imageSizeProblem(bytes, item.format, name)) throw fail();
  return bytes;
}

const pathKey = (path: string[]) => path.map((p) => p.toLocaleLowerCase()).join('/');

/** The Portfolio folder in Seven HD, if there is one (names ignore case). */
export function findPortfolio(tree: Tree = useFsStore.getState().tree): FsNode | undefined {
  const lower = PORTFOLIO_NAME.toLocaleLowerCase();
  return children(tree, ROOT).find((n) => n.kind === 'folder' && n.name.toLocaleLowerCase() === lower);
}

/**
 * Fetches and checks every file, then adds the portfolio to Seven HD in one change,
 * as "Portfolio" (or "Portfolio 2"... if that name is taken). Returns the new folder's id.
 */
export async function seedPortfolio(manifest: PortfolioManifest, fetchFn: Fetch = fetch): Promise<string> {
  const files = manifest.items.filter((i): i is PortfolioFile => i.kind === 'file');
  const bytes = await Promise.all(files.map((f) => fetchFile(f, fetchFn)));
  const contents = new Map(files.map((f, i) => [f, bytes[i]!] as const));

  const rootId = crypto.randomUUID();
  const ids = new Map<string, string>([['', rootId]]);
  const plans: ((tree: Tree, now: number) => Change)[] = [
    (tree, now) => planCreateFolder(tree, ROOT, rootId, now, uniqueName(tree, ROOT, PORTFOLIO_NAME)),
  ];
  const written: [string, Uint8Array<ArrayBuffer>][] = [];
  for (const item of manifest.items) {
    const id = crypto.randomUUID();
    const parentId = ids.get(pathKey(item.path.slice(0, -1)));
    const name = item.path[item.path.length - 1];
    if (!parentId || !name) throw new ManifestError('The portfolio list is malformed.');
    ids.set(pathKey(item.path), id);
    if (item.kind === 'folder') {
      plans.push((tree, now) => planCreateFolder(tree, parentId, id, now, name));
    } else {
      const data = contents.get(item);
      if (!data) throw new ManifestError('The portfolio list is malformed.');
      plans.push((tree, now) => planAddFile(tree, parentId, id, name, data.length, detectFormat(data), now));
      written.push([id, data]);
    }
  }
  await useFsStore.getState().batch(plans, written);
  return rootId;
}

/** Opens the Portfolio folder in Finder, or says it can't be found. */
export function openPortfolio(folderId = findPortfolio()?.id) {
  if (!folderId) {
    notify({ message: 'The Portfolio folder can\'t be found.', detail: 'Choose Restore Portfolio in Welcome to get a fresh copy.' });
    return;
  }
  const store = useWindowStore.getState();
  const existing = store.windows.find((w) => w.appId === 'finder' && w.data.folderId === folderId);
  if (existing) {
    if (existing.desktop !== store.currentDesktop) store.switchDesktop(existing.desktop);
    store.focus(existing.id);
    return;
  }
  store.open('finder', { folderId });
}

/** Restore Portfolio: adds a fresh copy next to any existing one and opens it. */
export async function restorePortfolio(fetchFn: Fetch = fetch): Promise<void> {
  const manifest = await fetchManifest(fetchFn);
  if (!manifest) throw new ManifestError('The portfolio can\'t be reached right now. Check your connection and try again.');
  const id = await seedPortfolio(manifest, fetchFn);
  notify({ message: 'Portfolio restored.', detail: `It's in Seven HD as "${useFsStore.getState().tree[id]?.name ?? PORTFOLIO_NAME}".` });
  openPortfolio(id);
}

async function read(key: string): Promise<unknown> {
  try {
    return await readValue(key);
  } catch {
    return undefined;
  }
}

async function write(key: string, value: unknown) {
  // Flags are only kept when files are: otherwise the next visit should copy and welcome again.
  if (useFsStore.getState().status !== 'ok') return;
  try {
    await writeValue(key, value);
  } catch {
    // Not fatal: the worst case is the Welcome window opening again next time.
  }
}

async function start(fetchFn: Fetch) {
  let manifest: PortfolioManifest | null;
  try {
    manifest = await fetchManifest(fetchFn);
  } catch (err) {
    notify({ message: 'The portfolio couldn\'t be copied to Seven HD.', detail: err instanceof Error ? err.message : undefined });
    return;
  }
  if (!manifest) return;
  const [seeded, welcomed] = await Promise.all([read(SEEDED_KEY), read(WELCOME_KEY)]);
  if (welcomed !== true) {
    useWindowStore.getState().open('welcome');
    await write(WELCOME_KEY, true);
  }
  if (seeded === manifest.version) return;
  if (findPortfolio()) {
    // Never overwrite the visitor's copy; say a newer one is available if this browser had an older one.
    await write(SEEDED_KEY, manifest.version);
    if (typeof seeded === 'string') notify({ message: 'There\'s a newer portfolio.', detail: 'Choose Restore Portfolio in Welcome to get a fresh copy.' });
    return;
  }
  try {
    await seedPortfolio(manifest, fetchFn);
    await write(SEEDED_KEY, manifest.version);
  } catch (err) {
    console.warn('SEVEN OS: portfolio not copied.', err);
    notify({ message: 'The portfolio couldn\'t be copied to Seven HD.', detail: err instanceof Error ? err.message : undefined });
  }
}

let started: Promise<void> | null = null;

/** Runs once per page load, after the filesystem has loaded. Never throws. */
export function startPortfolio(fetchFn: Fetch = fetch): Promise<void> {
  started ??= start(fetchFn).catch((err: unknown) => console.warn('SEVEN OS: portfolio start-up failed.', err));
  return started;
}

/** For tests: lets startPortfolio run again. */
export function resetPortfolioStart() {
  started = null;
}
