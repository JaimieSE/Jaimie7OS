import { create } from 'zustand';
import { db } from '../persistence/db';
import { detectFormat, formatSize, MAX_IMPORT_BYTES } from './content';
import {
  applyChange, FsError, planAddFile, planCopy, planCreateFolder, planEmptyTrash, planMove, planRename, planRestore, planTrash, planWriteFile,
  seedTree, validateTree, type Change, type FsNode, type Tree,
} from './tree';

const WELCOME = `Welcome to SEVEN OS.

Everything here is stored in this browser only. Nothing is sent anywhere.

Make a folder with File > New Folder. Drag items onto folders to move them, or onto the Trash to throw them away.
Use File > Import… to bring files in from your computer, and Special > Back Up… to save a copy of everything.
`;

type Status = 'loading' | 'ok' | 'unavailable';

interface FsStore {
  tree: Tree;
  /** 'unavailable': the browser refused storage or the stored data failed its checks. Changes then last until the tab closes. */
  status: Status;
  /** In memory only: bumped whenever a file's bytes change, so viewers know to reload. Renames don't change it. */
  revisions: Readonly<Record<string, number>>;
  load: () => Promise<void>;
  createFolder: (parentId: string, name?: string) => Promise<string>;
  rename: (id: string, name: string) => Promise<void>;
  /** Moves an item into a folder; with newName it is renamed in the same step. */
  move: (id: string, toId: string, newName?: string) => Promise<void>;
  trash: (id: string) => Promise<void>;
  restore: (id: string) => Promise<void>;
  emptyTrash: () => Promise<void>;
  /** Copies an item (a folder with everything in it) into a folder. Returns the copy's id. */
  copy: (id: string, toParentId: string) => Promise<string>;
  /**
   * Plans several changes against the latest tree, one after another, and commits them as one. If any plan throws, nothing changes.
   * `contents` are file bytes for files the plans add, keyed by the ids the caller gave them; they are written in the same transaction.
   */
  batch: (plans: ((tree: Tree, now: number) => Change)[], contents?: [string, Uint8Array<ArrayBuffer>][]) => Promise<void>;
  addFile: (parentId: string, name: string, bytes: Uint8Array<ArrayBuffer>) => Promise<string>;
  /** Replaces a file's contents. The format is detected again from the new bytes. */
  writeFile: (id: string, bytes: Uint8Array<ArrayBuffer>) => Promise<void>;
  readFile: (id: string) => Promise<Uint8Array<ArrayBuffer>>;
  /** Every file's bytes, for a backup. */
  readAllContents: () => Promise<Map<string, Uint8Array<ArrayBuffer>>>;
}

const newId = () => crypto.randomUUID();
/** Used instead of IndexedDB when status is 'unavailable'. */
const memory = new Map<string, Uint8Array<ArrayBuffer>>();

let queue: Promise<unknown> = Promise.resolve();
let revision = 0;
/** Runs filesystem changes one at a time, so each is planned against the latest tree. */
export function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

export const useFsStore = create<FsStore>()((set, get) => {
  /** Writes a change in one transaction, then shows it. If the write fails, nothing changes. */
  async function commit(change: Change, contents: [string, Uint8Array<ArrayBuffer>][] = []) {
    if (get().status === 'ok') {
      try {
        await db.transaction('rw', db.nodes, db.contents, async () => {
          if (change.remove.length) {
            await db.nodes.bulkDelete(change.remove);
            await db.contents.bulkDelete(change.remove);
          }
          if (change.put.length) await db.nodes.bulkPut(change.put);
          if (contents.length) await db.contents.bulkPut(contents.map(([id, bytes]) => ({ id, bytes })));
        });
      } catch (err) {
        console.warn('SEVEN OS: filesystem write failed.', err);
        throw new FsError("The disk couldn't be updated, so nothing was changed. The browser may be out of storage space.");
      }
    } else {
      change.remove.forEach((id) => memory.delete(id));
      contents.forEach(([id, bytes]) => memory.set(id, bytes));
    }
    set({ tree: applyChange(get().tree, change) });
  }

  const run = (plan: (tree: Tree, now: number) => Change) => exclusive(() => commit(plan(get().tree, Date.now())));

  function seed() {
    const welcome = new TextEncoder().encode(WELCOME);
    const { tree, welcomeId } = seedTree(Date.now(), newId, welcome.length);
    return { tree, contents: [[welcomeId, welcome]] as [string, Uint8Array<ArrayBuffer>][] };
  }

  return {
    tree: {},
    status: 'loading',
    revisions: {},

    load: () =>
      exclusive(async () => {
        try {
          const stored = await db.nodes.toArray();
          if (stored.length > 0) {
            set({ tree: validateTree(stored), status: 'ok' });
            return;
          }
          const { tree, contents } = seed();
          set({ status: 'ok' });
          await commit({ put: Object.values(tree), remove: [] }, contents);
        } catch (err) {
          // Stored data is left untouched so a later fix or restore can still use it.
          console.warn('SEVEN OS: filesystem unavailable, working in memory.', err);
          const { tree, contents } = seed();
          memory.clear();
          contents.forEach(([id, bytes]) => memory.set(id, bytes));
          set({ tree, status: 'unavailable' });
        }
      }),

    createFolder: (parentId, name) =>
      exclusive(async () => {
        const id = newId();
        await commit(planCreateFolder(get().tree, parentId, id, Date.now(), name));
        return id;
      }),
    rename: (id, name) => run((t, now) => planRename(t, id, name, now)),
    move: (id, toId, newName) => run((t, now) => planMove(t, id, toId, now, newName)),
    trash: (id) => run((t, now) => planTrash(t, id, now)),
    restore: (id) => run((t, now) => planRestore(t, id, now)),
    emptyTrash: () => run((t) => planEmptyTrash(t)),

    batch: (plans, contents = []) =>
      exclusive(async () => {
        const now = Date.now();
        let tree = get().tree;
        const put = new Map<string, FsNode>();
        const remove = new Set<string>();
        for (const plan of plans) {
          const change = plan(tree, now);
          tree = applyChange(tree, change);
          change.remove.forEach((id) => { put.delete(id); remove.add(id); });
          change.put.forEach((n) => { remove.delete(n.id); put.set(n.id, n); });
        }
        for (const [id, bytes] of contents) {
          const node = put.get(id);
          if (node?.kind !== 'file' || node.size !== bytes.length) throw new FsError('A file\'s contents don\'t match it.');
        }
        await commit({ put: [...put.values()], remove: [...remove] }, contents);
      }),

    copy: (id, toParentId) =>
      exclusive(async () => {
        const plan = planCopy(get().tree, id, toParentId, newId, Date.now());
        // readFile checks each file's bytes against its recorded size, so damaged contents are never copied.
        const contents: [string, Uint8Array<ArrayBuffer>][] = [];
        for (const [to, from] of plan.contentsFrom) contents.push([to, await get().readFile(from)]);
        await commit(plan, contents);
        return plan.rootId;
      }),

    addFile: (parentId, name, bytes) =>
      exclusive(async () => {
        const id = newId();
        await commit(planAddFile(get().tree, parentId, id, name, bytes.length, detectFormat(bytes), Date.now()), [[id, bytes]]);
        return id;
      }),

    writeFile: (id, bytes) =>
      exclusive(async () => {
        if (bytes.length > MAX_IMPORT_BYTES) throw new FsError(`Files can't be bigger than ${formatSize(MAX_IMPORT_BYTES)}.`);
        await commit(planWriteFile(get().tree, id, bytes.length, detectFormat(bytes), Date.now()), [[id, bytes]]);
        set((s) => ({ revisions: { ...s.revisions, [id]: ++revision } }));
      }),

    async readFile(id) {
      const node = get().tree[id];
      if (!node || node.kind !== 'file') throw new FsError('That file no longer exists.');
      const bytes = get().status === 'ok' ? (await db.contents.get(id))?.bytes : memory.get(id);
      if (!bytes || bytes.length !== node.size) throw new FsError(`The contents of "${node.name}" are missing or damaged.`);
      return bytes as Uint8Array<ArrayBuffer>;
    },

    async readAllContents() {
      if (get().status !== 'ok') return new Map(memory);
      const rows = await db.contents.toArray();
      return new Map(rows.map((r) => [r.id, r.bytes as Uint8Array<ArrayBuffer>]));
    },
  };
});

/** Replaces the whole filesystem and the settings in one transaction (used by Restore). */
export function replaceEverything(tree: Tree, contents: Map<string, Uint8Array<ArrayBuffer>>, settings: unknown) {
  return exclusive(async () => {
    const wasOk = useFsStore.getState().status === 'ok';
    try {
      // Always try real storage, so a restore can repair stored data that failed to load.
      await db.transaction('rw', db.kv, db.nodes, db.contents, async () => {
        await db.nodes.clear();
        await db.contents.clear();
        await db.nodes.bulkAdd(Object.values(tree));
        await db.contents.bulkAdd([...contents].map(([id, bytes]) => ({ id, bytes })));
        await db.kv.put({ key: 'settings', value: settings });
      });
      memory.clear();
      useFsStore.setState({ tree, status: 'ok', revisions: allRevised(tree) });
    } catch (err) {
      if (wasOk) throw new FsError("The backup couldn't be saved. Nothing was changed.");
      console.warn('SEVEN OS: restore kept in memory only.', err);
      memory.clear();
      contents.forEach((bytes, id) => memory.set(id, bytes));
      useFsStore.setState({ tree, revisions: allRevised(tree) });
    }
  });
}

/** After a restore every file's bytes may differ, even where ids match. */
const allRevised = (tree: Tree) => Object.fromEntries(Object.keys(tree).map((id) => [id, ++revision]));
