import { useFsStore, replaceEverything } from './filesystem/fsStore';
import { FsError, validateTree, type Tree } from './filesystem/tree';
import { validateSettings, type Settings } from './settings/settings';
import { useSettingsStore } from './settings/settingsStore';

/** Largest backup file Restore will read: 200 MB. */
export const MAX_BACKUP_BYTES = 200 * 1024 * 1024;
const FORMAT = 'seven-os-backup';
const VERSION = 1;

export interface Backup { tree: Tree; contents: Map<string, Uint8Array<ArrayBuffer>>; settings: Settings }

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(text) || text.length % 4 !== 0) throw new FsError('The backup has damaged file contents.');
  let raw: string;
  try {
    raw = atob(text);
  } catch {
    throw new FsError('The backup has damaged file contents.');
  }
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

export function serializeBackup(b: Backup, now = new Date()): string {
  return JSON.stringify({
    format: FORMAT,
    version: VERSION,
    created: now.toISOString(),
    settings: b.settings,
    items: Object.values(b.tree),
    contents: Object.fromEntries([...b.contents].map(([id, bytes]) => [id, toBase64(bytes)])),
  });
}

/** Checks a backup completely before anything is changed. Throws an FsError that says what is wrong. */
export function parseBackup(text: string): Backup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new FsError("This isn't a SEVEN OS backup file.");
  }
  if (typeof raw !== 'object' || raw === null || (raw as { format?: unknown }).format !== FORMAT) {
    throw new FsError("This isn't a SEVEN OS backup file.");
  }
  const { version, items, contents: rawContents, settings } = raw as Record<string, unknown>;
  if (version !== VERSION) throw new FsError('This backup was made by a version of SEVEN OS that this one can\'t read.');
  const tree = validateTree(items);
  if (typeof rawContents !== 'object' || rawContents === null || Array.isArray(rawContents)) throw new FsError('The backup has no file contents.');
  const contents = new Map<string, Uint8Array<ArrayBuffer>>();
  for (const node of Object.values(tree)) {
    if (node.kind !== 'file') continue;
    const encoded = (rawContents as Record<string, unknown>)[node.id];
    if (typeof encoded !== 'string') throw new FsError(`The backup is missing the contents of "${node.name}".`);
    const bytes = fromBase64(encoded);
    if (bytes.length !== node.size) throw new FsError(`The contents of "${node.name}" in the backup are damaged.`);
    contents.set(node.id, bytes);
  }
  if (Object.keys(rawContents).length !== contents.size) throw new FsError('The backup has contents that belong to no file.');
  return { tree, contents, settings: validateSettings(settings) };
}

export async function makeBackup(): Promise<string> {
  const fs = useFsStore.getState();
  return serializeBackup({ tree: fs.tree, contents: await fs.readAllContents(), settings: useSettingsStore.getState().settings });
}

/** Replaces all SEVEN OS data with a checked backup. */
export async function restoreBackup(b: Backup) {
  await replaceEverything(b.tree, b.contents, b.settings);
  useSettingsStore.setState({ settings: b.settings });
}
