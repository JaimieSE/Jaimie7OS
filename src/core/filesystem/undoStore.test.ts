import { db } from '../persistence/db';
import { useFsStore } from './fsStore';
import { children, ROOT, TRASH, type FsNode } from './tree';
import { MAX_UNDO, pushEntry, stepProblem, undoable, undoLabel, undoLast, useUndoStore, type UndoEntry } from './undoStore';

const fs = () => useFsStore.getState();
const entries = () => useUndoStore.getState().entries;
const byName = (parentId: string, name: string): FsNode => {
  const n = children(fs().tree, parentId).find((c) => c.name === name);
  if (!n) throw new Error(`no ${name}`);
  return n;
};
const names = (parentId: string) => children(fs().tree, parentId).map((n) => n.name);
const entry = (label: string): UndoEntry => ({ label, steps: [{ op: 'trash', id: label, expectParent: ROOT }] });

beforeEach(async () => {
  await db.delete();
  await db.open();
  useFsStore.setState({ tree: {}, status: 'loading' });
  await fs().load();
  useUndoStore.getState().clear();
});

describe('undo stack', () => {
  it(`keeps the newest ${MAX_UNDO} entries and ignores empty ones`, () => {
    let stack: UndoEntry[] = [];
    for (let i = 0; i < MAX_UNDO + 5; i++) stack = pushEntry(stack, entry(`e${i}`));
    expect(stack).toHaveLength(MAX_UNDO);
    expect(stack[0]!.label).toBe('e5');
    expect(stack.at(-1)!.label).toBe(`e${MAX_UNDO + 4}`);
    expect(pushEntry(stack, { label: 'none', steps: [] })).toEqual(stack);
  });

  it('labels the newest change, or none', () => {
    expect(undoLabel()).toBeNull();
    useUndoStore.getState().push(entry('Rename'));
    expect(undoLabel()).toBe('Rename');
  });

  it('finds steps that no longer apply', () => {
    const docs = byName(ROOT, 'Documents');
    const tree = fs().tree;
    expect(stepProblem(tree, { op: 'rename', id: 'gone', name: 'x', expectName: 'y' })).toMatch(/no longer exists/);
    expect(stepProblem(tree, { op: 'rename', id: docs.id, name: 'x', expectName: 'Other' })).toMatch(/changed/);
    expect(stepProblem(tree, { op: 'rename', id: docs.id, name: 'x', expectName: 'Documents' })).toBeNull();
    expect(stepProblem(tree, { op: 'move', id: docs.id, toId: 'gone', name: 'x', expectParent: ROOT })).toMatch(/is gone/);
    expect(stepProblem(tree, { op: 'move', id: docs.id, toId: TRASH, name: 'x', expectParent: ROOT })).toMatch(/is gone/);
    expect(stepProblem(tree, { op: 'move', id: docs.id, toId: ROOT, name: 'x', expectParent: TRASH })).toMatch(/moved/);
    expect(stepProblem(tree, { op: 'trash', id: docs.id, expectParent: TRASH })).toMatch(/moved/);
  });
});

describe('undoable Finder changes', () => {
  it('undoes a rename', async () => {
    const docs = byName(ROOT, 'Documents').id;
    await undoable.rename(docs, 'Letters');
    expect(undoLabel()).toBe('Rename');
    await undoLast();
    expect(fs().tree[docs]!.name).toBe('Documents');
    expect(entries()).toEqual([]);
  });

  it('records nothing when a change does nothing or fails', async () => {
    const docs = byName(ROOT, 'Documents').id;
    await undoable.rename(docs, 'Documents');
    await undoable.move(docs, ROOT);
    await expect(undoable.rename(docs, 'System Folder')).rejects.toThrow();
    expect(entries()).toEqual([]);
  });

  it('undoes a move and a Move to Trash, restoring the original name', async () => {
    const docs = byName(ROOT, 'Documents').id;
    const welcome = byName(docs, 'Welcome.txt').id;
    await undoable.move(welcome, ROOT);
    expect(undoLabel()).toBe('Move');
    await undoLast();
    expect(fs().tree[welcome]!.parentId).toBe(docs);

    // A same-named item in the Trash makes the trashed one "Welcome 2.txt"; Undo brings back the old name.
    const other = await fs().addFile(ROOT, 'Welcome.txt', new TextEncoder().encode('x') as Uint8Array<ArrayBuffer>);
    await fs().trash(other);
    await undoable.trash(welcome);
    expect(fs().tree[welcome]).toMatchObject({ parentId: TRASH, name: 'Welcome 2.txt' });
    expect(undoLabel()).toBe('Move to Trash');
    await undoLast();
    expect(fs().tree[welcome]).toMatchObject({ parentId: docs, name: 'Welcome.txt' });
    expect(fs().tree[welcome]!.trashedFrom).toBeUndefined();
  });

  it('undoes dragging something out of the Trash by putting it back in the Trash', async () => {
    const docs = byName(ROOT, 'Documents').id;
    await fs().trash(docs);
    await undoable.move(docs, ROOT);
    await undoLast();
    expect(fs().tree[docs]!.parentId).toBe(TRASH);
  });

  it('undoes Put Away and New Folder by moving the item to the Trash', async () => {
    const docs = byName(ROOT, 'Documents').id;
    await fs().trash(docs);
    await undoable.restore(docs);
    expect(undoLabel()).toBe('Put Away');
    await undoLast();
    expect(fs().tree[docs]!.parentId).toBe(TRASH);

    const id = await undoable.createFolder(ROOT);
    expect(undoLabel()).toBe('New Folder');
    await undoLast();
    expect(fs().tree[id]!.parentId).toBe(TRASH);
  });

  it('undoes newest first', async () => {
    const docs = byName(ROOT, 'Documents').id;
    await undoable.rename(docs, 'A');
    await undoable.rename(docs, 'B');
    await undoLast();
    expect(fs().tree[docs]!.name).toBe('A');
    await undoLast();
    expect(fs().tree[docs]!.name).toBe('Documents');
    await undoLast();
    expect(fs().tree[docs]!.name).toBe('Documents');
  });

  it('refuses and drops an undo whose item is gone, changing nothing', async () => {
    const docs = byName(ROOT, 'Documents').id;
    await undoable.trash(docs);
    await fs().emptyTrash();
    const before = fs().tree;
    await expect(undoLast()).rejects.toThrow('"Move to Trash" can\'t be undone. The item no longer exists.');
    expect(fs().tree).toBe(before);
    expect(entries()).toEqual([]);
  });

  it('refuses an undo when the item was changed since, e.g. by the Terminal', async () => {
    const docs = byName(ROOT, 'Documents').id;
    await undoable.rename(docs, 'Letters');
    await fs().rename(docs, 'Mail');
    await expect(undoLast()).rejects.toThrow(/changed since/);
    expect(names(ROOT)).toContain('Mail');
  });

  it('refuses a move back when the old name is now taken, and drops it', async () => {
    const docs = byName(ROOT, 'Documents').id;
    const welcome = byName(docs, 'Welcome.txt').id;
    await undoable.move(welcome, ROOT);
    await fs().addFile(docs, 'Welcome.txt', new TextEncoder().encode('x') as Uint8Array<ArrayBuffer>);
    await expect(undoLast()).rejects.toThrow(/already an item named/);
    expect(fs().tree[welcome]!.parentId).toBe(ROOT);
    expect(entries()).toEqual([]);
  });
});
