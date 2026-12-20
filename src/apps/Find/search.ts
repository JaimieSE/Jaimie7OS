import { ROOT, TRASH, type FsNode, type Tree } from '../../core/filesystem/tree';

/**
 * Pure filesystem search for the Find app. Matches names (case-insensitive substring) and the
 * contents of text files (strict UTF-8). Runs in chunks, can be cancelled, and caps both the
 * bytes it reads and the number of results.
 */
export const MAX_QUERY = 200;
export const MAX_SCAN_BYTES = 20 * 1024 * 1024;
export const MAX_RESULTS = 200;
/** Characters of context shown on each side of a content match. */
const CONTEXT = 30;
const MAX_SNIPPET_MATCH = 60;

export interface Snippet { before: string; match: string; after: string }

export interface SearchMatch {
  id: string;
  name: string;
  kind: FsNode['kind'];
  format?: FsNode['format'];
  /** Full path, starting with "/" for Seven HD or "Trash/" for items in the Trash. */
  path: string;
  inTrash: boolean;
  by: 'name' | 'content';
  snippet?: Snippet;
}

export interface SearchOptions {
  includeTrash?: boolean;
  maxBytes?: number;
  maxResults?: number;
  signal?: AbortSignal;
  /** Items handled between pauses that let the page update. */
  chunkSize?: number;
  /** How to pause between chunks; defaults to a zero-length timeout. */
  pause?: () => Promise<void>;
}

export interface SearchResult {
  matches: SearchMatch[];
  /** Stopped at maxResults. */
  tooManyResults: boolean;
  /** Some text files weren't read because maxBytes was reached. */
  tooManyBytes: boolean;
  cancelled: boolean;
  bytesScanned: number;
}

/** Reads a file's bytes. Usually useFsStore.getState().readFile. */
export type ReadBytes = (id: string) => Promise<Uint8Array>;

/** The query as searched: trimmed and limited in length. Empty means "no search". */
export function normalizeQuery(query: unknown): string {
  return typeof query === 'string' ? query.trim().slice(0, MAX_QUERY) : '';
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// eslint-disable-next-line no-control-regex
const CONTROL_OR_SPACE = /[\s\u0000-\u001f\u007f]+/g;
const flatten = (s: string) => s.replace(CONTROL_OR_SPACE, ' ');

/** A short plain-text excerpt around a match, on one line. */
export function makeSnippet(text: string, index: number, length: number): Snippet {
  const start = Math.max(0, index - CONTEXT);
  const end = Math.min(text.length, index + length + CONTEXT);
  let match = flatten(text.slice(index, index + length));
  if (match.length > MAX_SNIPPET_MATCH) match = match.slice(0, MAX_SNIPPET_MATCH) + '…';
  return {
    before: (start > 0 ? '…' : '') + flatten(text.slice(start, index)).trimStart(),
    match,
    after: flatten(text.slice(index + length, end)).trimEnd() + (end < text.length ? '…' : ''),
  };
}

/** Where an item is: its path ("/Documents/a.txt", or "Trash/old.txt" for the Trash), or null if missing or detached. Safe on cycles. */
function locate(tree: Tree, id: string): { path: string; inTrash: boolean } | null {
  const names: string[] = [];
  const limit = Object.keys(tree).length;
  for (let n = tree[id]; n; n = n.parentId === null ? undefined : tree[n.parentId]) {
    if (n.id === ROOT) return { path: '/' + names.join('/'), inTrash: false };
    if (n.id === TRASH) return { path: ['Trash', ...names].join('/'), inTrash: true };
    if (n.parentId === null || names.length > limit) return null;
    names.unshift(n.name);
  }
  return null;
}

/** Like pathOf in resolve.ts, but also shows items in the Trash ("Trash/old notes.txt"). '' if the item can't be placed. */
export const displayPath = (tree: Tree, id: string): string => locate(tree, id)?.path ?? '';

/** Every item, folders first then by name, depth first from Seven HD (then the Trash). Excludes the two fixed folders. */
function walk(tree: Tree, includeTrash: boolean): FsNode[] {
  const byParent = new Map<string, FsNode[]>();
  for (const n of Object.values(tree)) {
    if (n.parentId === null) continue;
    const list = byParent.get(n.parentId);
    if (list) list.push(n);
    else byParent.set(n.parentId, [n]);
  }
  const order = (a: FsNode, b: FsNode) =>
    a.kind === b.kind ? a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }) : a.kind === 'folder' ? -1 : 1;
  const out: FsNode[] = [];
  const seen = new Set<string>();
  const stack = [...(includeTrash ? [TRASH] : []), ROOT];
  // Iterative so a deep tree can't overflow the stack; `seen` guards against cycles in bad data.
  const visit = (id: string) => {
    const kids = (byParent.get(id) ?? []).slice().sort(order).reverse();
    for (const k of kids) if (!seen.has(k.id)) stack.push(k.id);
  };
  while (stack.length) {
    const id = stack.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    const node = tree[id];
    if (!node) continue;
    if (id !== ROOT && id !== TRASH) out.push(node);
    if (node.kind === 'folder') visit(id);
  }
  return out;
}

const defaultPause = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Searches names and plain-text contents. Never throws for unreadable files; they are skipped. */
export async function searchTree(tree: Tree, query: string, read: ReadBytes, options: SearchOptions = {}): Promise<SearchResult> {
  const { includeTrash = false, maxBytes = MAX_SCAN_BYTES, maxResults = MAX_RESULTS, signal, chunkSize = 50, pause = defaultPause } = options;
  const result: SearchResult = { matches: [], tooManyResults: false, tooManyBytes: false, cancelled: false, bytesScanned: 0 };
  const q = normalizeQuery(query);
  if (q === '') return result;
  const pattern = new RegExp(escapeRegExp(q), 'iu');
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const nodes = walk(tree, includeTrash);

  const add = (node: FsNode, by: SearchMatch['by'], snippet?: Snippet) => {
    const where = locate(tree, node.id);
    if (!where) return;
    result.matches.push({ id: node.id, name: node.name, kind: node.kind, format: node.format, path: where.path, inTrash: where.inTrash, by, snippet });
  };

  let sinceBreak = 0;
  for (const node of nodes) {
    if (signal?.aborted) return { ...result, cancelled: true };
    if (result.matches.length >= maxResults) {
      result.tooManyResults = true;
      break;
    }
    if (++sinceBreak >= chunkSize) {
      sinceBreak = 0;
      await pause();
      if (signal?.aborted) return { ...result, cancelled: true };
    }
    if (pattern.test(node.name)) {
      add(node, 'name');
      continue;
    }
    if (node.kind !== 'file' || node.format !== 'text') continue;
    if (result.bytesScanned + node.size > maxBytes) {
      result.tooManyBytes = true;
      continue;
    }
    let bytes: Uint8Array;
    try {
      bytes = await read(node.id);
    } catch {
      continue;
    }
    if (signal?.aborted) return { ...result, cancelled: true };
    result.bytesScanned += bytes.length;
    let text: string;
    try {
      text = decoder.decode(bytes);
    } catch {
      continue;
    }
    const m = pattern.exec(text);
    if (m) add(node, 'content', makeSnippet(text, m.index, m[0].length));
  }
  return result;
}
