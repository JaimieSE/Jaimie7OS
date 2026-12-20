import { create } from 'zustand';
import { useFsStore } from './fsStore';
import { FsError, isInside, planMove, planRename, planTrash, TRASH, type Tree } from './tree';

/**
 * Undo for Finder changes made in this session. Each entry holds the steps that reverse one change.
 * Steps only ever run through the filesystem store's own validated actions, and each records what the
 * item should look like now, so an undo that no longer fits (the item is gone or was changed since) is refused.
 */
export type UndoStep =
  /** Rename `id` back to `name`; it must still be called `expectName`. */
  | { op: 'rename'; id: string; name: string; expectName: string }
  /** Move `id` back into `toId` as `name`; it must still be in `expectParent`. */
  | { op: 'move'; id: string; toId: string; name: string; expectParent: string }
  /** Move `id` (something made by the change) to the Trash; it must still be in `expectParent`. */
  | { op: 'trash'; id: string; expectParent: string };

export interface UndoEntry { label: string; steps: UndoStep[] }

export const MAX_UNDO = 20;

/** Adds an entry, keeping only the newest MAX_UNDO. Entries with no steps are ignored. */
export function pushEntry(stack: readonly UndoEntry[], entry: UndoEntry): UndoEntry[] {
  if (entry.steps.length === 0) return [...stack];
  return [...stack, entry].slice(-MAX_UNDO);
}

/** Why a step can no longer be undone, or null if it still applies. */
export function stepProblem(tree: Tree, step: UndoStep): string | null {
  const node = tree[step.id];
  if (!node) return 'The item no longer exists.';
  switch (step.op) {
    case 'rename':
      return node.name === step.expectName ? null : 'The item has changed since.';
    case 'move': {
      if (node.parentId !== step.expectParent) return 'The item has been moved since.';
      const to = tree[step.toId];
      if (!to || to.kind !== 'folder' || isInside(tree, step.toId, TRASH)) return 'The folder it came from is gone.';
      return null;
    }
    case 'trash':
      return node.parentId === step.expectParent ? null : 'The item has been moved since.';
  }
}

interface UndoStore {
  entries: UndoEntry[];
  push: (entry: UndoEntry) => void;
  clear: () => void;
}

export const useUndoStore = create<UndoStore>()((set) => ({
  entries: [],
  push: (entry) => set((s) => ({ entries: pushEntry(s.entries, entry) })),
  clear: () => set({ entries: [] }),
}));

/** The label of the change Undo would reverse, e.g. "Rename", or null if there is none. */
export const undoLabel = (): string | null => useUndoStore.getState().entries.at(-1)?.label ?? null;

/**
 * Reverses the newest change and drops it from the stack. If it no longer applies, nothing changes
 * and the FsError explains why. Steps run newest first.
 */
export async function undoLast(): Promise<void> {
  const entry = useUndoStore.getState().entries.at(-1);
  if (!entry) return;
  useUndoStore.setState((s) => ({ entries: s.entries.slice(0, -1) }));
  // Every step is checked against the tree inside the same queued batch that applies it, so nothing can change in between.
  const check = (tree: Tree) => {
    for (const step of entry.steps) {
      const problem = stepProblem(tree, step);
      if (problem) throw new FsError(`"${entry.label}" can't be undone. ${problem}`);
    }
    return { put: [], remove: [] };
  };
  await useFsStore.getState().batch([
    check,
    ...[...entry.steps].reverse().map((step) => (tree: Tree, now: number) =>
      step.op === 'rename' ? planRename(tree, step.id, step.name, now)
        : step.op === 'move' ? planMove(tree, step.id, step.toId, now, step.name)
        : planTrash(tree, step.id, now)),
  ]);
}

const tree = () => useFsStore.getState().tree;

/**
 * Finder's filesystem actions: the same as the store's, but each one that changes something
 * leaves an entry for Undo.
 */
export const undoable = {
  async rename(id: string, name: string) {
    const before = tree()[id];
    await useFsStore.getState().rename(id, name);
    const after = tree()[id];
    if (before && after && after.name !== before.name) {
      useUndoStore.getState().push({ label: 'Rename', steps: [{ op: 'rename', id, name: before.name, expectName: after.name }] });
    }
  },

  /** Moves an item (into the Trash too). Undo puts it back where it was, under its old name. */
  async move(id: string, toId: string) {
    const before = tree()[id];
    await useFsStore.getState().move(id, toId);
    recordMove(id, before);
  },

  async trash(id: string) {
    const before = tree()[id];
    await useFsStore.getState().trash(id);
    recordMove(id, before);
  },

  async restore(id: string) {
    await useFsStore.getState().restore(id);
    const after = tree()[id];
    if (after?.parentId) useUndoStore.getState().push({ label: 'Put Away', steps: [{ op: 'trash', id, expectParent: after.parentId }] });
  },

  async createFolder(parentId: string) {
    const id = await useFsStore.getState().createFolder(parentId);
    useUndoStore.getState().push({ label: 'New Folder', steps: [{ op: 'trash', id, expectParent: parentId }] });
    return id;
  },
};

/** Records how to move an item back after a move, if it actually moved or was renamed. */
function recordMove(id: string, before: Tree[string] | undefined) {
  const after = tree()[id];
  if (!before?.parentId || !after?.parentId || (after.parentId === before.parentId && after.name === before.name)) return;
  const label = after.parentId === TRASH ? 'Move to Trash' : 'Move';
  // Something dragged out of the Trash goes back to the Trash (items can't be renamed on the way in).
  const step: UndoStep = isInside(tree(), before.parentId, TRASH)
    ? { op: 'trash', id, expectParent: after.parentId }
    : { op: 'move', id, toId: before.parentId, name: before.name, expectParent: after.parentId };
  useUndoStore.getState().push({ label, steps: [step] });
}
