import { db } from '../persistence/db';
import { useFsStore } from './fsStore';
import { applyChange, children, FsError, planCopy, ROOT, seedTree, TRASH, validateTree, type FsNode, type Tree } from './tree';

const T0 = 1_000;
const NOW = 2_000;
let counter = 0;
const nextId = () => `00000000-0000-0000-0000-${(++counter).toString(16).padStart(12, '0')}`;

const folderNode = (id: string, parentId: string, name: string, extra: Partial<FsNode> = {}): FsNode =>
  ({ id, parentId, name, kind: 'folder', size: 0, created: T0, modified: T0, ...extra });
const fileNode = (id: string, parentId: string, name: string, extra: Partial<FsNode> = {}): FsNode =>
  ({ id, parentId, name, kind: 'file', format: 'text', size: 3, created: T0, modified: T0, ...extra });

/** Seven HD / Documents / { Inner / { Deep.txt, Deeper / }, notes.txt } */
function makeTree() {
  counter = 0;
  const { tree } = seedTree(T0, nextId, 10);
  const docs = Object.values(tree).find((n) => n.name === 'Documents')!.id;
  const [inner, deep, deeper, notes] = [nextId(), nextId(), nextId(), nextId()];
  return {
    tree: applyChange(tree, {
      put: [folderNode(inner, docs, 'Inner'), fileNode(deep, inner, 'Deep.txt'), folderNode(deeper, inner, 'Deeper'), fileNode(notes, docs, 'notes.txt')],
      remove: [],
    }),
    docs, inner, deep, deeper, notes,
  };
}

const kids = (tree: Tree, id: string) => children(tree, id).map((n) => n.name);

describe('planCopy', () => {
  it('copies a file next to itself with a numbered name and records where its bytes come from', () => {
    const { tree, docs, notes } = makeTree();
    const plan = planCopy(tree, notes, docs, nextId, NOW);
    expect(plan.remove).toEqual([]);
    expect(plan.put).toHaveLength(1);
    expect(plan.put[0]).toMatchObject({ id: plan.rootId, parentId: docs, name: 'notes 2.txt', kind: 'file', format: 'text', size: 3, created: NOW });
    expect(plan.contentsFrom).toEqual([[plan.rootId, notes]]);
    const next = applyChange(tree, plan);
    expect(kids(next, docs)).toEqual(['Inner', 'notes 2.txt', 'notes.txt', 'Welcome.txt']);
    // The result is still a valid tree.
    expect(() => validateTree(Object.values(next))).not.toThrow();
  });

  it('keeps the name when copying into another folder where it is free', () => {
    const { tree, notes } = makeTree();
    const plan = planCopy(tree, notes, ROOT, nextId, NOW);
    expect(plan.put[0]).toMatchObject({ parentId: ROOT, name: 'notes.txt' });
  });

  it('copies a folder deeply with fresh ids, keeping names inside', () => {
    const { tree, docs, inner, deep, deeper } = makeTree();
    const plan = planCopy(tree, inner, docs, nextId, NOW);
    const next = applyChange(tree, plan);
    expect(plan.put).toHaveLength(3);
    const ids = plan.put.map((n) => n.id);
    expect(new Set(ids).size).toBe(3);
    for (const id of ids) expect(tree[id]).toBeUndefined();
    expect(next[plan.rootId]).toMatchObject({ name: 'Inner 2', parentId: docs, kind: 'folder' });
    expect(kids(next, plan.rootId)).toEqual(['Deeper', 'Deep.txt']);
    const deepCopy = children(next, plan.rootId).find((n) => n.name === 'Deep.txt')!;
    expect(plan.contentsFrom).toEqual([[deepCopy.id, deep]]);
    // The originals are untouched.
    expect(next[inner]).toEqual(tree[inner]);
    expect(next[deeper]).toEqual(tree[deeper]);
    expect(() => validateTree(Object.values(next))).not.toThrow();
  });

  it('drops the Trash record when copying out of the Trash', () => {
    const { tree, notes } = makeTree();
    const trashed = applyChange(tree, { put: [{ ...tree[notes]!, parentId: TRASH, trashedFrom: ROOT }], remove: [] });
    const plan = planCopy(trashed, notes, ROOT, nextId, NOW);
    expect(plan.put[0]!.trashedFrom).toBeUndefined();
  });

  it('refuses Seven HD, the Trash, missing items and non-folder targets', () => {
    const { tree, docs, notes } = makeTree();
    expect(() => planCopy(tree, ROOT, docs, nextId, NOW)).toThrow("Seven HD can't be copied.");
    expect(() => planCopy(tree, TRASH, docs, nextId, NOW)).toThrow("The Trash can't be copied.");
    expect(() => planCopy(tree, 'nope', docs, nextId, NOW)).toThrow(FsError);
    expect(() => planCopy(tree, docs, notes, nextId, NOW)).toThrow('Items can only go into folders.');
    expect(() => planCopy(tree, notes, 'missing', nextId, NOW)).toThrow(FsError);
  });

  it('refuses pasting into the Trash or a folder inside it', () => {
    const { tree, inner, notes } = makeTree();
    expect(() => planCopy(tree, notes, TRASH, nextId, NOW)).toThrow("Items can't be pasted into the Trash.");
    const trashed = applyChange(tree, { put: [{ ...tree[inner]!, parentId: TRASH }], remove: [] });
    expect(() => planCopy(trashed, notes, inner, nextId, NOW)).toThrow("Items can't be pasted into the Trash.");
  });

  it('refuses copying a folder into itself or something inside it', () => {
    const { tree, inner, deeper, docs } = makeTree();
    expect(() => planCopy(tree, inner, inner, nextId, NOW)).toThrow('"Inner" can\'t be copied into itself.');
    expect(() => planCopy(tree, docs, deeper, nextId, NOW)).toThrow('"Documents" can\'t be copied into itself.');
  });

  it('refuses ids that are already taken or repeated', () => {
    const { tree, inner, docs, notes } = makeTree();
    expect(() => planCopy(tree, notes, docs, () => notes, NOW)).toThrow(FsError);
    expect(() => planCopy(tree, inner, docs, () => '00000000-0000-0000-0000-0000000000ff', NOW)).toThrow(FsError);
  });

  it('stops on a malformed tree with a loop instead of running forever', () => {
    const { tree, docs } = makeTree();
    const a = nextId();
    const b = nextId();
    // b claims to be inside a, and a inside b: unreachable from Seven HD, but copying a must still end.
    const looped = applyChange(tree, { put: [folderNode(a, b, 'A'), folderNode(b, a, 'B')], remove: [] });
    const plan = planCopy(looped, a, docs, nextId, NOW);
    expect(plan.put.map((n) => n.name)).toEqual(['A', 'B']);
  });
});

describe('fsStore.copy', () => {
  const fs = () => useFsStore.getState();
  const byName = (parentId: string, name: string) => children(fs().tree, parentId).find((n) => n.name === name)!;
  const text = (s: string) => new TextEncoder().encode(s) as Uint8Array<ArrayBuffer>;
  const decode = (b: Uint8Array) => new TextDecoder().decode(b);

  beforeEach(async () => {
    await db.delete();
    await db.open();
    useFsStore.setState({ tree: {}, status: 'loading' });
    await fs().load();
  });

  it('copies a folder with its files and their contents in one write, which survives a reload', async () => {
    const docs = byName(ROOT, 'Documents').id;
    const sub = await fs().createFolder(docs, 'Sub');
    await fs().addFile(sub, 'a.txt', text('alpha'));
    const copyId = await fs().copy(docs, ROOT);
    expect(fs().tree[copyId]).toMatchObject({ name: 'Documents 2', parentId: ROOT });
    const subCopy = byName(copyId, 'Sub');
    expect(decode(await fs().readFile(byName(subCopy.id, 'a.txt').id))).toBe('alpha');
    expect(decode(await fs().readFile(byName(copyId, 'Welcome.txt').id))).toMatch(/^Welcome to SEVEN OS/);

    useFsStore.setState({ tree: {}, status: 'loading' });
    await fs().load();
    expect(children(fs().tree, ROOT).map((n) => n.name)).toEqual(['Documents', 'Documents 2', 'System Folder']);
    expect(decode(await fs().readFile(byName(byName(copyId, 'Sub').id, 'a.txt').id))).toBe('alpha');
  });

  it('changes nothing if a file being copied has damaged contents', async () => {
    const docs = byName(ROOT, 'Documents').id;
    const welcome = byName(docs, 'Welcome.txt').id;
    await db.contents.delete(welcome);
    const before = fs().tree;
    await expect(fs().copy(docs, ROOT)).rejects.toThrow(/missing or damaged/);
    expect(fs().tree).toBe(before);
    expect(await db.nodes.count()).toBe(Object.keys(before).length);
  });

  it('works in memory when storage is unavailable', async () => {
    useFsStore.setState({ status: 'unavailable' });
    const docs = byName(ROOT, 'Documents').id;
    const welcome = byName(docs, 'Welcome.txt').id;
    // Switching to memory mode by hand leaves memory empty, so give the file some bytes first.
    await fs().writeFile(welcome, text('hi'));
    const copyId = await fs().copy(welcome, docs);
    expect(decode(await fs().readFile(copyId))).toBe('hi');
  });
});
