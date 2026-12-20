import { db } from '../persistence/db';
import { exclusive, replaceEverything, useFsStore } from './fsStore';
import { children, FsError, planAddFile, planCreateFolder, planMove, planRename, ROOT, TRASH, type FsNode } from './tree';

const fs = () => useFsStore.getState();
const byName = (name: string) => Object.values(fs().tree).find((n) => n.name === name)!;
const node = (id: string) => {
  const n = fs().tree[id];
  if (!n) throw new Error(`no node ${id}`);
  return n;
};
const storedNodes = async () => (await db.nodes.toArray()).sort((a, b) => a.id.localeCompare(b.id));
const sortedTree = () => Object.values(fs().tree).sort((a, b) => a.id.localeCompare(b.id));
const text = (s: string) => new TextEncoder().encode(s) as Uint8Array<ArrayBuffer>;
const decode = (b: Uint8Array) => new TextDecoder().decode(b);

async function freshLoad() {
  useFsStore.setState({ tree: {}, status: 'loading' });
  await fs().load();
}

beforeEach(async () => {
  vi.restoreAllMocks();
  await db.delete();
  await db.open();
  useFsStore.setState({ tree: {}, status: 'loading' });
});

describe('filesystem store: load', () => {
  it('has crypto.randomUUID in the test environment', () => {
    expect(typeof crypto.randomUUID).toBe('function');
  });

  it('seeds a fresh disk on an empty database', async () => {
    await fs().load();
    expect(fs().status).toBe('ok');
    expect(node(ROOT).name).toBe('Seven HD');
    expect(node(TRASH).name).toBe('Trash');
    expect(children(fs().tree, ROOT).map((n) => n.name)).toEqual(['Documents', 'System Folder']);
    const welcome = byName('Welcome.txt');
    expect(welcome.parentId).toBe(byName('Documents').id);
    expect(await db.nodes.count()).toBe(5);
    expect(decode(await fs().readFile(welcome.id))).toMatch(/^Welcome to SEVEN OS/);
  });

  it('keeps data across a fresh load', async () => {
    await fs().load();
    const id = await fs().createFolder(ROOT);
    await fs().rename(id, 'Projects');
    const fileId = await fs().addFile(id, 'a.txt', text('abc'));
    const before = sortedTree();

    await freshLoad();
    expect(fs().status).toBe('ok');
    expect(sortedTree()).toEqual(before);
    expect(decode(await fs().readFile(fileId))).toBe('abc');
  });

  it('works in memory without touching stored rows when stored nodes are corrupt', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const bad = [{ id: '../x', parentId: null, name: 'evil', kind: 'folder', size: 0, created: 0, modified: 0 }] as unknown as FsNode[];
    await db.nodes.bulkPut(bad);
    await fs().load();
    expect(fs().status).toBe('unavailable');
    expect(warn).toHaveBeenCalled();
    expect(node(ROOT).name).toBe('Seven HD');
    expect(await storedNodes()).toEqual(bad);

    const id = await fs().createFolder(ROOT);
    const fileId = await fs().addFile(id, 'mem.txt', text('in memory'));
    await fs().trash(fileId);
    expect(node(fileId).parentId).toBe(TRASH);
    await fs().restore(fileId);
    expect(decode(await fs().readFile(fileId))).toBe('in memory');
    const welcome = byName('Welcome.txt');
    expect(decode(await fs().readFile(welcome.id))).toMatch(/^Welcome/);
    expect((await fs().readAllContents()).size).toBe(2);
    expect(await storedNodes()).toEqual(bad);
  });

  it('works in memory when the database cannot be read', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(db.nodes, 'toArray').mockRejectedValueOnce(new Error('blocked'));
    await fs().load();
    expect(fs().status).toBe('unavailable');
    await fs().createFolder(ROOT);
    expect(byName('untitled folder')).toBeDefined();
    expect(await db.nodes.count()).toBe(0);
  });
});

describe('filesystem store: operations', () => {
  beforeEach(async () => {
    await fs().load();
  });

  it('creates, renames, moves, trashes, restores and writes each change to IndexedDB', async () => {
    const a = await fs().createFolder(ROOT);
    expect((await db.nodes.get(a))?.name).toBe('untitled folder');
    await fs().rename(a, '  Projects ');
    expect((await db.nodes.get(a))?.name).toBe('Projects');
    const docs = byName('Documents').id;
    await fs().move(a, docs);
    expect((await db.nodes.get(a))?.parentId).toBe(docs);
    await fs().trash(a);
    expect(await db.nodes.get(a)).toMatchObject({ parentId: TRASH, trashedFrom: docs });
    await fs().restore(a);
    const back = await db.nodes.get(a);
    expect(back?.parentId).toBe(docs);
    expect(back).not.toHaveProperty('trashedFrom');
    expect(await storedNodes()).toEqual(sortedTree());
  });

  it('rejects invalid names without changing anything', async () => {
    const docs = byName('Documents').id;
    const before = await storedNodes();
    for (const bad of ['', '..', 'a/b', 'a\u0000b', 'x'.repeat(256), 'system folder']) {
      await expect(fs().rename(docs, bad)).rejects.toThrow(FsError);
    }
    expect(await storedNodes()).toEqual(before);
    expect(sortedTree()).toEqual(before);
  });

  it('reads back file bytes and detects the format from content', async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
    const id = await fs().addFile(ROOT, 'notes.txt', png);
    expect(fs().tree[id]).toMatchObject({ format: 'png', size: png.length });
    expect(Array.from(await fs().readFile(id))).toEqual(Array.from(png));
    const t = await fs().addFile(ROOT, 'photo.png', text('just text'));
    expect(node(t).format).toBe('text');
  });

  it('readFile throws when the stored size does not match, is missing, or the item is a folder', async () => {
    const id = await fs().addFile(ROOT, 'a.txt', text('abcd'));
    await db.contents.put({ id, bytes: text('ab') });
    await expect(fs().readFile(id)).rejects.toThrow(/missing or damaged/);
    await db.contents.delete(id);
    await expect(fs().readFile(id)).rejects.toThrow(/missing or damaged/);
    await expect(fs().readFile(ROOT)).rejects.toThrow(/no longer exists/);
    await expect(fs().readFile('nope')).rejects.toThrow(/no longer exists/);
  });

  it('emptyTrash removes items and their contents for good, keeping the Trash', async () => {
    const docs = byName('Documents').id;
    const welcome = byName('Welcome.txt').id;
    const loose = await fs().addFile(ROOT, 'b.txt', text('b'));
    await fs().trash(docs);
    await fs().trash(loose);
    // Nothing is removed until Empty Trash.
    expect(await db.contents.get(welcome)).toBeDefined();
    expect(await db.contents.get(loose)).toBeDefined();

    await fs().emptyTrash();
    expect(fs().tree[TRASH]).toBeDefined();
    for (const id of [docs, welcome, loose]) {
      expect(fs().tree[id]).toBeUndefined();
      expect(await db.nodes.get(id)).toBeUndefined();
      expect(await db.contents.get(id)).toBeUndefined();
    }
    expect(await db.contents.count()).toBe(0);
    expect(await db.nodes.get(TRASH)).toBeDefined();
  });

  it('runs parallel operations in order so each gets a unique name', async () => {
    const [a, b, c] = await Promise.all([fs().createFolder(ROOT), fs().createFolder(ROOT), fs().createFolder(ROOT)]);
    expect([node(a).name, node(b).name, node(c).name]).toEqual([
      'untitled folder', 'untitled folder 2', 'untitled folder 3',
    ]);
    const [x, y] = await Promise.all([fs().addFile(ROOT, 'same.txt', text('1')), fs().addFile(ROOT, 'SAME.txt', text('2'))]);
    expect(node(x).name).toBe('same.txt');
    expect(node(y).name).toBe('SAME 2.txt');
  });

  it('exclusive runs tasks one at a time and keeps going after a failure', async () => {
    const log: string[] = [];
    const slow = exclusive(async () => {
      await new Promise((r) => setTimeout(r, 20));
      log.push('first');
      throw new Error('boom');
    });
    const fast = exclusive(async () => {
      log.push('second');
      return 2;
    });
    await expect(slow).rejects.toThrow('boom');
    await expect(fast).resolves.toBe(2);
    expect(log).toEqual(['first', 'second']);
  });

  it('a failed transaction throws FsError and leaves the tree and IndexedDB unchanged', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const docs = byName('Documents').id;
    const treeBefore = fs().tree;
    const dbBefore = await storedNodes();
    vi.spyOn(db, 'transaction').mockRejectedValueOnce(new Error('QuotaExceededError') as never);
    await expect(fs().rename(docs, 'Papers')).rejects.toThrow(FsError);
    expect(fs().tree).toBe(treeBefore);
    expect(await storedNodes()).toEqual(dbBefore);
    // The store keeps working afterwards.
    await fs().rename(docs, 'Papers');
    expect((await db.nodes.get(docs))?.name).toBe('Papers');
  });

  it('a write failing midway rolls back the whole change', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const treeBefore = fs().tree;
    const nodesBefore = await storedNodes();
    const contentsBefore = await db.contents.count();
    vi.spyOn(db.contents, 'bulkPut').mockRejectedValueOnce(new Error('quota'));
    await expect(fs().addFile(ROOT, 'big.bin', text('data'))).rejects.toThrow(/couldn't be updated/);
    expect(fs().tree).toBe(treeBefore);
    expect(await storedNodes()).toEqual(nodesBefore);
    expect(await db.contents.count()).toBe(contentsBefore);
  });

  it('a failed node write during Empty Trash keeps everything in the Trash', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const welcome = byName('Welcome.txt').id;
    await fs().trash(welcome);
    vi.spyOn(db.contents, 'bulkDelete').mockRejectedValueOnce(new Error('quota'));
    await expect(fs().emptyTrash()).rejects.toThrow(FsError);
    expect(node(welcome).parentId).toBe(TRASH);
    expect(await db.nodes.get(welcome)).toBeDefined();
    expect(await db.contents.get(welcome)).toBeDefined();
  });

  it('readAllContents returns every file', async () => {
    const id = await fs().addFile(ROOT, 'x.txt', text('x'));
    const all = await fs().readAllContents();
    expect([...all.keys()].sort()).toEqual([byName('Welcome.txt').id, id].sort());
  });

  it('replaceEverything swaps the tree, contents and settings in IndexedDB', async () => {
    const welcome = byName('Welcome.txt');
    const tree = { [ROOT]: node(ROOT), [TRASH]: node(TRASH), [welcome.id]: { ...welcome, parentId: ROOT, size: 2 } };
    await replaceEverything(tree, new Map([[welcome.id, text('hi')]]), { soundEnabled: false });
    expect(fs().tree).toBe(tree);
    expect(await db.nodes.count()).toBe(3);
    expect(decode(await fs().readFile(welcome.id))).toBe('hi');
    expect((await db.kv.get('settings'))?.value).toEqual({ soundEnabled: false });
  });
});

describe('filesystem store: writeFile', () => {
  it('replaces the bytes, size, format and date, and survives a reload', async () => {
    await fs().load();
    const welcome = byName('Welcome.txt');
    await fs().writeFile(welcome.id, text('New text.'));
    expect(node(welcome.id)).toMatchObject({ size: 9, format: 'text' });
    expect(node(welcome.id).modified).toBeGreaterThanOrEqual(welcome.modified);
    await freshLoad();
    expect(decode(await fs().readFile(welcome.id))).toBe('New text.');
  });

  it('detects the format again from the new bytes', async () => {
    await fs().load();
    const welcome = byName('Welcome.txt');
    await fs().writeFile(welcome.id, new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]));
    expect(node(welcome.id).format).toBe('png');
  });

  it('refuses a missing file, a folder, a file in the Trash and anything over 5 MB', async () => {
    await fs().load();
    const welcome = byName('Welcome.txt');
    await expect(fs().writeFile('00000000-0000-0000-0000-000000000000', text('x'))).rejects.toThrow(FsError);
    await expect(fs().writeFile(byName('Documents').id, text('x'))).rejects.toThrow(FsError);
    await expect(fs().writeFile(welcome.id, new Uint8Array(5 * 1024 * 1024 + 1))).rejects.toThrow(FsError);
    await fs().trash(welcome.id);
    await expect(fs().writeFile(welcome.id, text('x'))).rejects.toThrow(/Trash/);
  });

  it('leaves the old contents if the write fails', async () => {
    await fs().load();
    const welcome = byName('Welcome.txt');
    const before = decode(await fs().readFile(welcome.id));
    vi.spyOn(db, 'transaction').mockRejectedValueOnce(new Error('quota'));
    await expect(fs().writeFile(welcome.id, text('Lost'))).rejects.toThrow(FsError);
    expect(node(welcome.id).size).toBe(welcome.size);
    expect(decode(await fs().readFile(welcome.id))).toBe(before);
  });
});

describe('filesystem store: batch', () => {
  it('applies several plans in order as one change', async () => {
    await fs().load();
    const docs = byName('Documents');
    const sys = byName('System Folder');
    await fs().batch([
      (t, now) => planRename(t, docs.id, 'Letters', now),
      (t, now) => planMove(t, docs.id, sys.id, now),
    ]);
    expect(node(docs.id)).toMatchObject({ name: 'Letters', parentId: sys.id });
    await freshLoad();
    expect(node(docs.id)).toMatchObject({ name: 'Letters', parentId: sys.id });
  });

  it('changes nothing, in memory or on disk, if any plan fails', async () => {
    await fs().load();
    const docs = byName('Documents');
    const before = await storedNodes();
    await expect(
      fs().batch([
        (t, now) => planRename(t, docs.id, 'Letters', now),
        (t, now) => planRename(t, docs.id, '..', now),
      ]),
    ).rejects.toThrow(FsError);
    expect(node(docs.id).name).toBe('Documents');
    expect(await storedNodes()).toEqual(before);
  });

  it('writes file contents in the same change', async () => {
    await fs().load();
    const folderId = crypto.randomUUID();
    const fileId = crypto.randomUUID();
    const bytes = text('hello');
    await fs().batch([
      (t, now) => planCreateFolder(t, ROOT, folderId, now, 'Box'),
      (t, now) => planAddFile(t, folderId, fileId, 'a.txt', bytes.length, 'text', now),
    ], [[fileId, bytes]]);
    await freshLoad();
    expect(node(fileId)).toMatchObject({ name: 'a.txt', parentId: folderId });
    expect(decode(await fs().readFile(fileId))).toBe('hello');
  });

  it('refuses contents that match no new file, or the wrong size, and changes nothing', async () => {
    await fs().load();
    const before = await storedNodes();
    const fileId = crypto.randomUUID();
    await expect(fs().batch([(t, now) => planAddFile(t, ROOT, fileId, 'a.txt', 3, 'text', now)], [[fileId, text('hello')]])).rejects.toThrow(FsError);
    await expect(fs().batch([], [[crypto.randomUUID(), text('x')]])).rejects.toThrow(FsError);
    expect(await storedNodes()).toEqual(before);
  });
});
