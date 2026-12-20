import { isValidName } from './path';
import { isInside, ROOT, TRASH, type FsNode, type Tree } from './tree';

/**
 * Resolves typed paths ("Documents/Welcome.txt", "/", "..") to filesystem ids.
 * Pure and app-agnostic. "/" is Seven HD; "." and ".." are handled here and ".." never goes above Seven HD.
 * The Trash can never be reached: it isn't inside Seven HD, and anything in it is treated as not found.
 */
export const MAX_PATH_LENGTH = 1024;
export const MAX_PATH_SEGMENTS = 64;

export type Resolved = { ok: true; id: string } | { ok: false; error: string };
export type SplitPath = { ok: true; parent: string; name: string } | { ok: false; error: string };

const fail = (error: string) => ({ ok: false as const, error });
/** Shortens a name for a message. */
const shown = (name: string) => (name.length > 40 ? `${name.slice(0, 40)}…` : name);
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;

/** Checks the raw text of a path. Returns an error message, or null if it can be used. */
function checkInput(input: string): string | null {
  if (input === '') return 'A path can\'t be empty.';
  if (input.length > MAX_PATH_LENGTH) return `A path can't be longer than ${MAX_PATH_LENGTH} characters.`;
  if (CONTROL.test(input)) return 'A path can\'t contain control characters.';
  return null;
}

/** True if the item exists and is outside the Trash. */
const usable = (tree: Tree, id: string) => tree[id] !== undefined && id !== TRASH && !isInside(tree, id, TRASH);

/** The item named `name` in a folder: an exact match first, else one that differs only in case. */
export function findChild(tree: Tree, parentId: string, name: string): FsNode | undefined {
  const inFolder = Object.values(tree).filter((n) => n.parentId === parentId && n.id !== TRASH);
  const lower = name.toLocaleLowerCase();
  return inFolder.find((n) => n.name === name) ?? inFolder.find((n) => n.name.toLocaleLowerCase() === lower);
}

export function resolvePath(tree: Tree, cwdId: string, input: string): Resolved {
  const bad = checkInput(input);
  if (bad) return fail(bad);
  const absolute = input.startsWith('/');
  if (!absolute && (!usable(tree, cwdId) || tree[cwdId]?.kind !== 'folder')) return fail('The current folder can\'t be found.');
  if (!tree[ROOT]) return fail('Seven HD can\'t be found.');
  const segments = input.split('/').filter((s) => s !== '');
  if (segments.length > MAX_PATH_SEGMENTS) return fail(`A path can't have more than ${MAX_PATH_SEGMENTS} parts.`);

  let cur: FsNode = absolute ? tree[ROOT] : tree[cwdId]!;
  for (const seg of segments) {
    if (seg === '.') continue;
    if (seg === '..') {
      if (cur.id !== ROOT && cur.parentId !== null) cur = tree[cur.parentId] ?? cur;
      continue;
    }
    if (!isValidName(seg)) return fail(`"${shown(seg)}" isn't a valid name.`);
    if (cur.kind !== 'folder') return fail(`"${cur.name}" isn't a folder.`);
    const next = findChild(tree, cur.id, seg);
    if (!next || !usable(tree, next.id)) return fail(`"${shown(seg)}" can't be found.`);
    cur = next;
  }
  return usable(tree, cur.id) ? { ok: true, id: cur.id } : fail('That item can\'t be found.');
}

/** "/Documents/Welcome.txt" for an item, "/" for Seven HD, or null if it is missing or in the Trash. */
export function pathOf(tree: Tree, id: string): string | null {
  if (!usable(tree, id)) return null;
  const names: string[] = [];
  for (let n = tree[id]; n && n.id !== ROOT; n = n.parentId === null ? undefined : tree[n.parentId]) {
    if (n.parentId === null || names.length > Object.keys(tree).length) return null;
    names.unshift(n.name);
  }
  return '/' + names.join('/');
}

/**
 * Splits a path into the folder part and the last name, for commands that create or rename
 * an item ("a/b/New" → parent "a/b", name "New"; "New" → parent ".", "/New" → parent "/").
 * The parent still has to be resolved with resolvePath.
 */
export function splitParent(input: string): SplitPath {
  const bad = checkInput(input);
  if (bad) return fail(bad);
  const trimmed = input.replace(/\/+$/, '');
  if (trimmed === '') return fail('Seven HD already exists.');
  const cut = trimmed.lastIndexOf('/');
  const name = trimmed.slice(cut + 1);
  const parent = cut === -1 ? '.' : trimmed.slice(0, cut).replace(/\/+$/, '') || '/';
  if (name === '.' || name === '..') return fail(`"${name}" is reserved. Choose another name.`);
  if (!isValidName(name)) return fail(`"${shown(name)}" isn't a valid name.`);
  if (parent.split('/').filter((s) => s !== '').length + 1 > MAX_PATH_SEGMENTS) return fail(`A path can't have more than ${MAX_PATH_SEGMENTS} parts.`);
  return { ok: true, parent, name };
}
