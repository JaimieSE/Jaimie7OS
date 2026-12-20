import { isValidName } from './path';

/**
 * The SEVEN OS filesystem as plain data: a map of nodes keyed by id.
 * Every function here is pure. Each change is planned as a `Change` first,
 * so the store can write it to IndexedDB before showing it (see fsStore.ts).
 */
export type FsKind = 'folder' | 'file';
/** What a file's bytes are, detected from its content, never its name. */
export type FileFormat = 'text' | 'png' | 'jpeg' | 'gif' | 'webp' | 'mp3' | 'wav' | 'ogg' | 'flac' | 'mp4' | 'binary';

export interface FsNode {
  id: string;
  parentId: string | null;
  name: string;
  kind: FsKind;
  format?: FileFormat;
  size: number;
  created: number;
  modified: number;
  /** For items in the Trash: the folder they came from, for Put Away. */
  trashedFrom?: string;
}

export type Tree = Readonly<Record<string, FsNode>>;
export interface Change { put: FsNode[]; remove: string[] }

export const ROOT = 'root';
export const TRASH = 'trash';
export const MAX_NAME = 255;

/** An error whose message is written for the user. */
export class FsError extends Error {}

const ID_PATTERN = /^(root|trash|[0-9a-f-]{36})$/;
const FORMATS: FileFormat[] = ['text', 'png', 'jpeg', 'gif', 'webp', 'mp3', 'wav', 'ogg', 'flac', 'mp4', 'binary'];

export function checkName(name: string): string {
  const trimmed = name.trim();
  if (trimmed === '') throw new FsError('A name can\'t be empty.');
  if (trimmed.length > MAX_NAME) throw new FsError(`A name can't be longer than ${MAX_NAME} characters.`);
  if (trimmed.includes('/')) throw new FsError('A name can\'t contain "/".');
  if (trimmed === '.' || trimmed === '..') throw new FsError(`"${trimmed}" is reserved. Choose another name.`);
  if (!isValidName(trimmed)) throw new FsError('A name can\'t contain control characters.');
  return trimmed;
}

const byName = (a: FsNode, b: FsNode) =>
  a.kind === b.kind ? a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }) : a.kind === 'folder' ? -1 : 1;

export function children(tree: Tree, id: string): FsNode[] {
  return Object.values(tree).filter((n) => n.parentId === id).sort(byName);
}

/** True if `id` is `ancestorId` or lies inside it. */
export function isInside(tree: Tree, id: string, ancestorId: string): boolean {
  for (let n: FsNode | undefined = tree[id]; n; n = n.parentId === null ? undefined : tree[n.parentId]) {
    if (n.id === ancestorId) return true;
  }
  return false;
}

/** Names are unique within a folder, ignoring case, as on a classic Mac. */
function nameTaken(tree: Tree, parentId: string, name: string, ignoreId?: string) {
  const lower = name.toLocaleLowerCase();
  return Object.values(tree).some((n) => n.parentId === parentId && n.id !== ignoreId && n.name.toLocaleLowerCase() === lower);
}

/** "untitled folder", then "untitled folder 2", "untitled folder 3"... */
export function uniqueName(tree: Tree, parentId: string, base: string, ignoreId?: string): string {
  if (!nameTaken(tree, parentId, base, ignoreId)) return base;
  // Number before the extension: "notes 2.txt", not "notes.txt 2".
  const dot = base.lastIndexOf('.');
  const [stem, ext] = dot > 0 && base.length - dot <= 10 ? [base.slice(0, dot), base.slice(dot)] : [base, ''];
  for (let i = 2; ; i++) {
    const suffix = ` ${i}${ext}`;
    const candidate = stem.slice(0, MAX_NAME - suffix.length) + suffix;
    if (!nameTaken(tree, parentId, candidate, ignoreId)) return candidate;
  }
}

function get(tree: Tree, id: string): FsNode {
  const n = tree[id];
  if (!n) throw new FsError('That item no longer exists.');
  return n;
}

function folder(tree: Tree, id: string): FsNode {
  const n = get(tree, id);
  if (n.kind !== 'folder') throw new FsError('Items can only go into folders.');
  return n;
}

function outOfTrash(node: FsNode): FsNode {
  const copy = { ...node };
  delete copy.trashedFrom;
  return copy;
}

function movable(tree: Tree, id: string): FsNode {
  if (id === ROOT || id === TRASH) throw new FsError(`${id === ROOT ? 'Seven HD' : 'The Trash'} can't be changed.`);
  return get(tree, id);
}

/** With no name, the folder is "untitled folder" (numbered if taken). A given name must be free. */
export function planCreateFolder(tree: Tree, parentId: string, id: string, now: number, name?: string): Change {
  folder(tree, parentId);
  if (isInside(tree, parentId, TRASH)) throw new FsError('New folders can\'t be made in the Trash.');
  if (name !== undefined) {
    const clean = checkName(name);
    if (nameTaken(tree, parentId, clean, id)) throw new FsError(`There's already an item named "${clean}" here.`);
    return { put: [{ id, parentId, name: clean, kind: 'folder', size: 0, created: now, modified: now }], remove: [] };
  }
  name = uniqueName(tree, parentId, 'untitled folder');
  return { put: [{ id, parentId, name, kind: 'folder', size: 0, created: now, modified: now }], remove: [] };
}

export function planAddFile(tree: Tree, parentId: string, id: string, name: string, size: number, format: FileFormat, now: number): Change {
  folder(tree, parentId);
  if (isInside(tree, parentId, TRASH)) throw new FsError('Files can\'t be added to the Trash.');
  const clean = uniqueName(tree, parentId, checkName(name));
  return { put: [{ id, parentId, name: clean, kind: 'file', format, size, created: now, modified: now }], remove: [] };
}

/** Replaces a file's contents: new size, format and modification date. */
export function planWriteFile(tree: Tree, id: string, size: number, format: FileFormat, now: number): Change {
  const node = tree[id];
  if (!node || node.kind !== 'file') throw new FsError('That file no longer exists.');
  if (isInside(tree, id, TRASH)) throw new FsError('Items in the Trash can\'t be changed. Put it away first.');
  return { put: [{ ...node, size, format, modified: now }], remove: [] };
}

export function planRename(tree: Tree, id: string, name: string, now: number): Change {
  const node = movable(tree, id);
  const clean = checkName(name);
  if (node.parentId && nameTaken(tree, node.parentId, clean, id)) throw new FsError(`There's already an item named "${clean}" here.`);
  return { put: [{ ...node, name: clean, modified: now }], remove: [] };
}

/** Moves an item into a folder, optionally giving it a new name in the same step. */
export function planMove(tree: Tree, id: string, toId: string, now: number, newName?: string): Change {
  const node = movable(tree, id);
  folder(tree, toId);
  const name = newName === undefined ? node.name : checkName(newName);
  if (node.parentId === toId && name === node.name) return { put: [], remove: [] };
  if (isInside(tree, toId, id)) throw new FsError(`"${node.name}" can't be moved into itself.`);
  if (isInside(tree, toId, TRASH)) {
    if (newName !== undefined) throw new FsError('Items can\'t be renamed as they go into the Trash.');
    return planTrash(tree, id, now);
  }
  if (nameTaken(tree, toId, name, id)) throw new FsError(`There's already an item named "${name}" there.`);
  return { put: [{ ...outOfTrash(node), parentId: toId, name, modified: now }], remove: [] };
}

/** Moves an item to the Trash, remembering where it came from. Renames it if the Trash has one of the same name. */
export function planTrash(tree: Tree, id: string, now: number): Change {
  const node = movable(tree, id);
  if (isInside(tree, id, TRASH)) return { put: [], remove: [] };
  return {
    put: [{ ...node, parentId: TRASH, name: uniqueName(tree, TRASH, node.name, id), trashedFrom: node.parentId ?? ROOT, modified: now }],
    remove: [],
  };
}

/** Put Away: back to the folder it came from, or Seven HD if that folder is gone or in the Trash. */
export function planRestore(tree: Tree, id: string, now: number): Change {
  const node = movable(tree, id);
  if (node.parentId !== TRASH) throw new FsError(`"${node.name}" isn't in the Trash.`);
  const from = node.trashedFrom;
  const to = from && tree[from]?.kind === 'folder' && !isInside(tree, from, TRASH) ? from : ROOT;
  return { put: [{ ...outOfTrash(node), parentId: to, name: uniqueName(tree, to, node.name, id), modified: now }], remove: [] };
}

/** A copy plan: the new items, the id of the top copy, and which file each copied file's bytes come from. */
export interface CopyPlan extends Change { rootId: string; contentsFrom: [newId: string, fromId: string][] }

/**
 * Copies an item into a folder: folders with everything in them, files with their contents.
 * The copy is numbered if the name is taken ("notes 2.txt"). Items keep their names inside a copied folder.
 */
export function planCopy(tree: Tree, id: string, toParentId: string, newId: () => string, now: number): CopyPlan {
  if (id === ROOT || id === TRASH) throw new FsError(`${id === ROOT ? 'Seven HD' : 'The Trash'} can't be copied.`);
  const source = get(tree, id);
  folder(tree, toParentId);
  if (isInside(tree, toParentId, TRASH)) throw new FsError('Items can\'t be pasted into the Trash.');
  if (isInside(tree, toParentId, id)) throw new FsError(`"${source.name}" can't be copied into itself.`);

  const put: FsNode[] = [];
  const contentsFrom: [string, string][] = [];
  const used = new Set<string>();
  const freshId = () => {
    const fresh = newId();
    if (tree[fresh] || used.has(fresh)) throw new FsError('Something went wrong, so nothing was copied.');
    used.add(fresh);
    return fresh;
  };
  const copyOne = (node: FsNode, parentId: string, name: string): string => {
    const copy: FsNode = { ...outOfTrash(node), id: freshId(), parentId, name, created: now, modified: now };
    put.push(copy);
    if (node.kind === 'file') contentsFrom.push([copy.id, node.id]);
    return copy.id;
  };

  const byParent = new Map<string, FsNode[]>();
  for (const n of Object.values(tree)) {
    if (n.parentId === null) continue;
    const list = byParent.get(n.parentId);
    if (list) list.push(n);
    else byParent.set(n.parentId, [n]);
  }

  const rootId = copyOne(source, toParentId, uniqueName(tree, toParentId, source.name));
  // Breadth-first through the folder. `seen` guards against a malformed tree with a loop.
  const seen = new Set<string>([id]);
  const queue: [from: string, to: string][] = source.kind === 'folder' ? [[id, rootId]] : [];
  for (let next = queue.shift(); next; next = queue.shift()) {
    const [from, to] = next;
    for (const child of byParent.get(from) ?? []) {
      if (seen.has(child.id)) continue;
      seen.add(child.id);
      const copied = copyOne(child, to, child.name);
      if (child.kind === 'folder') queue.push([child.id, copied]);
    }
  }
  return { put, remove: [], rootId, contentsFrom };
}

export function planEmptyTrash(tree: Tree): Change {
  return { put: [], remove: Object.keys(tree).filter((id) => id !== TRASH && isInside(tree, id, TRASH)) };
}

export function applyChange(tree: Tree, change: Change): Tree {
  const next: Record<string, FsNode> = { ...tree };
  for (const id of change.remove) delete next[id];
  for (const n of change.put) next[n.id] = n;
  return next;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

function validateNode(raw: unknown): FsNode {
  if (!isObj(raw)) throw new FsError('An item record is malformed.');
  const { id, parentId, name, kind, format, size, created, modified, trashedFrom } = raw;
  const special = id === ROOT || id === TRASH;
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) throw new FsError('An item has an invalid id.');
  if (special ? parentId !== null : typeof parentId !== 'string') throw new FsError('An item has an invalid folder.');
  if (typeof name !== 'string' || !isValidName(name) || name !== name.trim()) throw new FsError('An item has an invalid name.');
  if (kind !== 'folder' && kind !== 'file') throw new FsError('An item has an invalid kind.');
  if (special && kind !== 'folder') throw new FsError('Seven HD and the Trash must be folders.');
  if (kind === 'file' && !FORMATS.includes(format as FileFormat)) throw new FsError('A file has an invalid format.');
  if (!(typeof size === 'number' && Number.isSafeInteger(size) && size >= 0)) throw new FsError('An item has an invalid size.');
  if (!isTime(created) || !isTime(modified)) throw new FsError('An item has an invalid date.');
  if (trashedFrom !== undefined && (typeof trashedFrom !== 'string' || !ID_PATTERN.test(trashedFrom))) throw new FsError('An item has an invalid Trash record.');
  return {
    id, parentId: parentId as string | null, name, kind, size, created, modified,
    ...(kind === 'file' ? { format: format as FileFormat } : {}),
    ...(trashedFrom !== undefined ? { trashedFrom } : {}),
  };
}

/**
 * Checks a list of stored or restored records and builds a tree.
 * Rejects the whole list if anything is wrong: bad fields, duplicates, missing parents, cycles or name clashes.
 */
export function validateTree(raw: unknown): Tree {
  if (!Array.isArray(raw)) throw new FsError('The item list is malformed.');
  const tree: Record<string, FsNode> = {};
  for (const r of raw) {
    const n = validateNode(r);
    if (tree[n.id]) throw new FsError('Two items share an id.');
    tree[n.id] = n;
  }
  if (!tree[ROOT] || !tree[TRASH]) throw new FsError('Seven HD or the Trash is missing.');
  const seen = new Set<string>();
  for (const n of Object.values(tree)) {
    if (n.parentId === null) continue;
    const parent = tree[n.parentId];
    if (!parent || parent.kind !== 'folder') throw new FsError(`"${n.name}" is in a folder that doesn't exist.`);
    const key = `${n.parentId}/${n.name.toLocaleLowerCase()}`;
    if (seen.has(key)) throw new FsError(`Two items in one folder are named "${n.name}".`);
    seen.add(key);
    // Walking up must end at Seven HD or the Trash within the tree's size, or there is a cycle.
    let p: FsNode | undefined = n;
    for (let steps = 0; p && p.parentId !== null; steps++) {
      if (steps > raw.length) throw new FsError('The folders contain a loop.');
      p = tree[p.parentId];
    }
  }
  return tree;
}

/** A fresh disk: Seven HD with a Documents folder and a welcome note, and an empty Trash. */
export function seedTree(now: number, newId: () => string, welcomeSize: number): { tree: Tree; welcomeId: string } {
  const docs = newId();
  const welcomeId = newId();
  const nodes: FsNode[] = [
    { id: ROOT, parentId: null, name: 'Seven HD', kind: 'folder', size: 0, created: now, modified: now },
    { id: TRASH, parentId: null, name: 'Trash', kind: 'folder', size: 0, created: now, modified: now },
    { id: newId(), parentId: ROOT, name: 'System Folder', kind: 'folder', size: 0, created: now, modified: now },
    { id: docs, parentId: ROOT, name: 'Documents', kind: 'folder', size: 0, created: now, modified: now },
    { id: welcomeId, parentId: docs, name: 'Welcome.txt', kind: 'file', format: 'text', size: welcomeSize, created: now, modified: now },
  ];
  return { tree: Object.fromEntries(nodes.map((n) => [n.id, n])), welcomeId };
}
