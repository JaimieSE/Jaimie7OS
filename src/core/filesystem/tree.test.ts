import {
  applyChange, checkName, children, FsError, isInside, MAX_NAME, planAddFile, planCreateFolder, planEmptyTrash, planMove,
  planRename, planRestore, planTrash, ROOT, seedTree, TRASH, uniqueName, validateTree, type FsNode, type Tree,
} from './tree';

const T0 = 1_000;
const NOW = 2_000;

let counter = 0;
const nextId = () => `00000000-0000-0000-0000-${(++counter).toString(16).padStart(12, '0')}`;

function folderNode(id: string, parentId: string, name: string, extra: Partial<FsNode> = {}): FsNode {
  return { id, parentId, name, kind: 'folder', size: 0, created: T0, modified: T0, ...extra };
}

function fileNode(id: string, parentId: string, name: string, extra: Partial<FsNode> = {}): FsNode {
  return { id, parentId, name, kind: 'file', format: 'text', size: 3, created: T0, modified: T0, ...extra };
}

/** Seven HD / Trash / Documents / Documents/Inner / Documents/Note.txt */
function makeTree() {
  counter = 0;
  const { tree } = seedTree(T0, nextId, 10);
  const docs = Object.values(tree).find((n) => n.name === 'Documents')!.id;
  const inner = nextId();
  const note = nextId();
  return {
    tree: applyChange(tree, { put: [folderNode(inner, docs, 'Inner'), fileNode(note, docs, 'Note.txt')], remove: [] }),
    docs, inner, note,
  };
}

/** A node that must exist (the tests' trees are built by hand). */
function at(tree: Tree, id: string): FsNode {
  const n = tree[id];
  if (!n) throw new Error(`no node ${id}`);
  return n;
}

const run = (tree: Tree, change: ReturnType<typeof planMove>) => applyChange(tree, change);

describe('checkName', () => {
  it('trims and returns a valid name', () => {
    expect(checkName('  Report  ')).toBe('Report');
  });

  it.each([
    ['', /empty/],
    ['   ', /empty/],
    ['.', /reserved/],
    ['..', /reserved/],
    [' .. ', /reserved/],
    ['a/b', /"\/"/],
    ['/', /"\/"/],
    ['a\u0000b', /control/],
    ['a\nb', /control/],
    ['a\u007fb', /control/],
    ['x'.repeat(256), /longer than 255/],
  ])('rejects %j with a clear message', (name, msg) => {
    expect(() => checkName(name)).toThrow(FsError);
    expect(() => checkName(name)).toThrow(msg);
  });

  it('accepts exactly 255 characters, and 255 after trimming', () => {
    expect(checkName('x'.repeat(255))).toHaveLength(255);
    expect(checkName(` ${'x'.repeat(255)} `)).toHaveLength(255);
  });
});

describe('children and isInside', () => {
  it('lists folders first, then files, sorted by name', () => {
    const { tree, docs } = makeTree();
    expect(children(tree, docs).map((n) => n.name)).toEqual(['Inner', 'Note.txt', 'Welcome.txt']);
    expect(children(tree, ROOT).map((n) => n.name)).toEqual(['Documents', 'System Folder']);
    expect(children(tree, 'nope')).toEqual([]);
  });

  it('tells whether an item is inside another', () => {
    const { tree, docs, inner } = makeTree();
    expect(isInside(tree, inner, docs)).toBe(true);
    expect(isInside(tree, inner, ROOT)).toBe(true);
    expect(isInside(tree, docs, docs)).toBe(true);
    expect(isInside(tree, docs, inner)).toBe(false);
    expect(isInside(tree, inner, TRASH)).toBe(false);
    expect(isInside(tree, 'missing', ROOT)).toBe(false);
  });
});

describe('uniqueName', () => {
  it('returns the base when free, and suffixes otherwise', () => {
    const { tree } = makeTree();
    expect(uniqueName(tree, ROOT, 'untitled folder')).toBe('untitled folder');
    expect(uniqueName(tree, ROOT, 'documents')).toBe('documents 2');
  });

  it('counts up past taken suffixes', () => {
    const t = applyChange(makeTree().tree, {
      put: [folderNode(nextId(), ROOT, 'untitled folder'), folderNode(nextId(), ROOT, 'Untitled Folder 2')],
      remove: [],
    });
    expect(uniqueName(t, ROOT, 'untitled folder')).toBe('untitled folder 3');
  });

  it('numbers before a short extension, and treats a leading dot or a long tail as part of the name', () => {
    const { tree, docs } = makeTree();
    const t = applyChange(tree, {
      put: [folderNode(nextId(), docs, 'a.txt'), folderNode(nextId(), docs, '.profile'), folderNode(nextId(), docs, 'x.averyverylongtail')],
      remove: [],
    });
    expect(uniqueName(t, docs, 'Welcome.txt')).toBe('Welcome 2.txt');
    expect(uniqueName(t, docs, 'A.TXT')).toBe('A 2.TXT');
    expect(uniqueName(t, docs, '.profile')).toBe('.profile 2');
    expect(uniqueName(t, docs, 'x.averyverylongtail')).toBe('x.averyverylongtail 2');
  });

  it('keeps the extension when truncating a long name', () => {
    const long = `${'y'.repeat(251)}.txt`;
    const { tree, docs } = makeTree();
    const t = applyChange(tree, { put: [folderNode(nextId(), docs, long)], remove: [] });
    const name = uniqueName(t, docs, long);
    expect(name).toHaveLength(255);
    expect(name.endsWith(' 2.txt')).toBe(true);
  });

  it('ignores the item being renamed', () => {
    const { tree, docs } = makeTree();
    expect(uniqueName(tree, ROOT, 'Documents', docs)).toBe('Documents');
  });

  it('truncates so the suffixed name stays within 255 characters', () => {
    const long = 'x'.repeat(255);
    const t = applyChange(makeTree().tree, { put: [folderNode(nextId(), ROOT, long)], remove: [] });
    const name = uniqueName(t, ROOT, long);
    expect(name).toHaveLength(255);
    expect(name.endsWith(' 2')).toBe(true);
    expect(() => checkName(name)).not.toThrow();
  });
});

describe('planCreateFolder and planAddFile', () => {
  it('creates "untitled folder", then "untitled folder 2"', () => {
    let { tree } = makeTree();
    const a = nextId();
    tree = applyChange(tree, planCreateFolder(tree, ROOT, a, NOW));
    expect(tree[a]).toMatchObject({ parentId: ROOT, name: 'untitled folder', kind: 'folder', created: NOW, modified: NOW });
    const b = nextId();
    tree = applyChange(tree, planCreateFolder(tree, ROOT, b, NOW));
    expect(at(tree, b).name).toBe('untitled folder 2');
  });

  it('cannot create in a file, a missing folder, the Trash or a folder in the Trash', () => {
    const { tree, note, inner } = makeTree();
    expect(() => planCreateFolder(tree, note, nextId(), NOW)).toThrow(/only go into folders/);
    expect(() => planCreateFolder(tree, 'missing', nextId(), NOW)).toThrow(/no longer exists/);
    expect(() => planCreateFolder(tree, TRASH, nextId(), NOW)).toThrow(/Trash/);
    const trashed = run(tree, planTrash(tree, inner, NOW));
    expect(() => planCreateFolder(trashed, inner, nextId(), NOW)).toThrow(/Trash/);
    expect(() => planAddFile(tree, TRASH, nextId(), 'a.txt', 1, 'text', NOW)).toThrow(/Trash/);
    expect(() => planAddFile(trashed, inner, nextId(), 'a.txt', 1, 'text', NOW)).toThrow(/Trash/);
  });

  it('adds a file with a trimmed, unique name', () => {
    const { tree, docs } = makeTree();
    const id = nextId();
    const change = planAddFile(tree, docs, id, '  note.TXT ', 5, 'text', NOW);
    expect(change.put[0]).toMatchObject({ id, parentId: docs, name: 'note 2.TXT', kind: 'file', format: 'text', size: 5 });
  });

  it('rejects an invalid file name', () => {
    const { tree, docs } = makeTree();
    expect(() => planAddFile(tree, docs, nextId(), '..', 1, 'text', NOW)).toThrow(/reserved/);
    expect(() => planAddFile(tree, docs, nextId(), 'a\nb', 1, 'text', NOW)).toThrow(/control/);
  });
});

describe('planRename', () => {
  it('renames and trims', () => {
    const { tree, inner } = makeTree();
    const change = planRename(tree, inner, ' Outer ', NOW);
    expect(change.put[0]).toMatchObject({ id: inner, name: 'Outer', modified: NOW });
  });

  it('allows changing only the case of its own name', () => {
    const { tree, inner } = makeTree();
    expect(planRename(tree, inner, 'INNER', NOW).put[0]?.name).toBe('INNER');
  });

  it('rejects a case-insensitive clash with a sibling', () => {
    const { tree, inner } = makeTree();
    expect(() => planRename(tree, inner, 'note.txt', NOW)).toThrow(/already an item named "note.txt"/);
  });

  it('rejects invalid names', () => {
    const { tree, inner } = makeTree();
    for (const bad of ['', '  ', '.', '..', 'a/b', '\u0000', 'x'.repeat(256)]) {
      expect(() => planRename(tree, inner, bad, NOW)).toThrow(FsError);
    }
  });

  it('cannot rename Seven HD, the Trash or a missing item', () => {
    const { tree } = makeTree();
    expect(() => planRename(tree, ROOT, 'Disk', NOW)).toThrow(/Seven HD can't be changed/);
    expect(() => planRename(tree, TRASH, 'Bin', NOW)).toThrow(/The Trash can't be changed/);
    expect(() => planRename(tree, 'missing', 'x', NOW)).toThrow(/no longer exists/);
  });
});

describe('planMove', () => {
  it('moves an item into another folder', () => {
    const { tree, note, inner } = makeTree();
    const next = run(tree, planMove(tree, note, inner, NOW));
    expect(next[note]).toMatchObject({ parentId: inner, modified: NOW });
  });

  it('does nothing when moving to the same folder', () => {
    const { tree, note, docs } = makeTree();
    expect(planMove(tree, note, docs, NOW)).toEqual({ put: [], remove: [] });
  });

  it('cannot move a folder into itself or a descendant', () => {
    const { tree, docs, inner } = makeTree();
    expect(() => planMove(tree, docs, docs, NOW)).toThrow(/into itself/);
    expect(() => planMove(tree, docs, inner, NOW)).toThrow(/into itself/);
  });

  it('cannot move into a file or a missing folder', () => {
    const { tree, inner, note } = makeTree();
    expect(() => planMove(tree, inner, note, NOW)).toThrow(/only go into folders/);
    expect(() => planMove(tree, inner, 'missing', NOW)).toThrow(/no longer exists/);
  });

  it('cannot move Seven HD or the Trash', () => {
    const { tree, inner } = makeTree();
    expect(() => planMove(tree, ROOT, inner, NOW)).toThrow(/can't be changed/);
    expect(() => planMove(tree, TRASH, inner, NOW)).toThrow(/can't be changed/);
  });

  it('rejects a case-insensitive name clash in the destination', () => {
    const { tree, inner } = makeTree();
    const other = nextId();
    const t = applyChange(tree, { put: [fileNode(other, ROOT, 'NOTE.TXT')], remove: [] });
    expect(() => planMove(t, other, Object.values(t).find((n) => n.name === 'Documents')!.id, NOW)).toThrow(/already an item named/);
    expect(at(t, inner).parentId).not.toBe(ROOT);
  });

  it('moving into the Trash trashes and records where it came from', () => {
    const { tree, note, docs } = makeTree();
    const next = run(tree, planMove(tree, note, TRASH, NOW));
    expect(next[note]).toMatchObject({ parentId: TRASH, trashedFrom: docs });
  });

  it('moving into a folder inside the Trash puts the item in the Trash itself', () => {
    const { tree, note, inner, docs } = makeTree();
    const t = run(tree, planTrash(tree, inner, NOW));
    const next = run(t, planMove(t, note, inner, NOW));
    expect(next[note]).toMatchObject({ parentId: TRASH, trashedFrom: docs });
  });

  it('moving out of the Trash drops trashedFrom', () => {
    const { tree, note } = makeTree();
    const t = run(tree, planTrash(tree, note, NOW));
    const next = run(t, planMove(t, note, ROOT, NOW));
    expect(at(next, note).parentId).toBe(ROOT);
    expect(next[note]).not.toHaveProperty('trashedFrom');
  });
});

describe('planTrash and planRestore', () => {
  it('cannot trash Seven HD or the Trash', () => {
    const { tree } = makeTree();
    expect(() => planTrash(tree, ROOT, NOW)).toThrow(/can't be changed/);
    expect(() => planTrash(tree, TRASH, NOW)).toThrow(/can't be changed/);
  });

  it('renames on a clash in the Trash', () => {
    const { tree, note } = makeTree();
    const other = nextId();
    let t = applyChange(tree, { put: [fileNode(other, ROOT, 'note.txt')], remove: [] });
    t = run(t, planTrash(t, other, NOW));
    t = run(t, planTrash(t, note, NOW));
    expect(at(t, other).name).toBe('note.txt');
    expect(at(t, note).name).toBe('Note 2.txt');
  });

  it('does nothing for an item already in the Trash', () => {
    const { tree, note } = makeTree();
    const t = run(tree, planTrash(tree, note, NOW));
    expect(planTrash(t, note, NOW)).toEqual({ put: [], remove: [] });
  });

  it('Put Away returns the item to where it came from', () => {
    const { tree, note, docs } = makeTree();
    const t = run(tree, planTrash(tree, note, NOW));
    const back = run(t, planRestore(t, note, NOW + 1));
    expect(back[note]).toMatchObject({ parentId: docs, name: 'Note.txt', modified: NOW + 1 });
    expect(back[note]).not.toHaveProperty('trashedFrom');
  });

  it('Put Away goes to Seven HD if the original folder is gone', () => {
    const { tree, note, inner } = makeTree();
    let t = applyChange(tree, { put: [{ ...at(tree, note), parentId: inner }], remove: [] });
    t = run(t, planTrash(t, note, NOW));
    t = applyChange(t, { put: [], remove: [inner] });
    expect(run(t, planRestore(t, note, NOW))[note]?.parentId).toBe(ROOT);
  });

  it('Put Away goes to Seven HD if the original folder is in the Trash', () => {
    const { tree, note, docs } = makeTree();
    let t = run(tree, planTrash(tree, note, NOW));
    t = run(t, planTrash(t, docs, NOW));
    expect(run(t, planRestore(t, note, NOW))[note]?.parentId).toBe(ROOT);
  });

  it('Put Away renames on a clash', () => {
    const { tree, note, docs } = makeTree();
    let t = run(tree, planTrash(tree, note, NOW));
    t = applyChange(t, { put: [fileNode(nextId(), docs, 'NOTE.txt')], remove: [] });
    expect(run(t, planRestore(t, note, NOW))[note]).toMatchObject({ parentId: docs, name: 'Note 2.txt' });
  });

  it('Put Away rejects items not directly in the Trash', () => {
    const { tree, note, inner } = makeTree();
    expect(() => planRestore(tree, note, NOW)).toThrow(/isn't in the Trash/);
    const t = run(tree, planTrash(tree, inner, NOW));
    const child = nextId();
    const t2 = applyChange(t, { put: [fileNode(child, inner, 'c.txt')], remove: [] });
    expect(() => planRestore(t2, child, NOW)).toThrow(/isn't in the Trash/);
    expect(() => planRestore(t2, TRASH, NOW)).toThrow(/can't be changed/);
  });
});

describe('planEmptyTrash', () => {
  it('removes everything inside the Trash, nested items included, but not the Trash', () => {
    const { tree, docs, inner, note } = makeTree();
    const welcome = Object.values(tree).find((n) => n.name === 'Welcome.txt')!.id;
    const t = run(tree, planTrash(tree, docs, NOW));
    const change = planEmptyTrash(t);
    expect(change.put).toEqual([]);
    expect(change.remove.sort()).toEqual([docs, inner, note, welcome].sort());
    const after = applyChange(t, change);
    expect(after[TRASH]).toBeDefined();
    expect(after[ROOT]).toBeDefined();
    expect(Object.values(after).filter((n) => isInside(after, n.id, TRASH))).toEqual([after[TRASH]]);
  });

  it('is a no-op on an empty Trash', () => {
    expect(planEmptyTrash(makeTree().tree)).toEqual({ put: [], remove: [] });
  });
});

describe('applyChange', () => {
  it('does not mutate the original tree', () => {
    const { tree, note } = makeTree();
    const snapshot = structuredClone(tree);
    applyChange(tree, { put: [{ ...at(tree, note), name: 'x' }], remove: [ROOT] });
    expect(tree).toEqual(snapshot);
  });
});

describe('validateTree', () => {
  const valid = () => Object.values(makeTree().tree).map((n) => ({ ...n }));

  it('accepts a valid seeded tree', () => {
    const items = valid();
    const tree = validateTree(items);
    expect(Object.keys(tree)).toHaveLength(items.length);
    expect(at(tree, ROOT).name).toBe('Seven HD');
  });

  it('strips unknown fields and keeps trashedFrom', () => {
    const items: unknown[] = valid();
    const t = validateTree([...items.slice(0, -1), { ...(items.at(-1) as FsNode), evil: '<script>' }]);
    expect(Object.values(t).some((n) => 'evil' in n)).toBe(false);
    const { tree, note } = makeTree();
    const trashed = run(tree, planTrash(tree, note, NOW));
    expect(validateTree(Object.values(trashed))[note]?.trashedFrom).toBeDefined();
  });

  const reject = (items: unknown, msg: RegExp) => {
    expect(() => validateTree(items)).toThrow(FsError);
    expect(() => validateTree(items)).toThrow(msg);
  };

  it.each([null, undefined, {}, 'x', 42])('rejects a non-array %j', (raw) => reject(raw, /malformed/));

  it.each([null, 'x', 1, []])('rejects a non-object item %j', (item) => reject([...valid(), item], /malformed/));

  it.each(['../x', '<script>', '', 'ROOT', 'g'.repeat(36)])('rejects a bad id %j', (id) => {
    const items = valid();
    items.at(-1)!.id = id;
    reject(items, /invalid id/);
  });

  it('rejects a missing root or Trash', () => {
    reject(valid().filter((n) => n.id !== ROOT), /missing|folder that doesn't exist/);
    reject(valid().filter((n) => n.id !== TRASH), /missing/);
  });

  it('rejects duplicate ids', () => {
    const items = valid();
    reject([...items, { ...items[3]!, name: 'Copy' }], /share an id/);
  });

  it('rejects a missing parent', () => {
    const items = valid();
    items.at(-1)!.parentId = '00000000-0000-0000-0000-0000000000ff';
    reject(items, /doesn't exist/);
  });

  it('rejects a parent that is a file', () => {
    const { tree, note } = makeTree();
    reject([...Object.values(tree), fileNode(nextId(), note, 'child.txt')], /doesn't exist/);
  });

  it('rejects a cycle', () => {
    const { tree, docs, inner } = makeTree();
    const items = Object.values(tree).map((n) => (n.id === docs ? { ...n, parentId: inner } : n));
    reject(items, /loop/);
  });

  it('rejects a self-parent cycle', () => {
    const { tree, inner } = makeTree();
    reject(Object.values(tree).map((n) => (n.id === inner ? { ...n, parentId: inner } : n)), /loop/);
  });

  it('rejects a sibling name clash, ignoring case', () => {
    const { tree, docs } = makeTree();
    reject([...Object.values(tree), fileNode(nextId(), docs, 'NOTE.TXT')], /Two items in one folder/);
  });

  it('rejects a file without a valid format', () => {
    const { tree, note } = makeTree();
    reject(Object.values(tree).map((n) => (n.id === note ? { ...n, format: undefined } : n)), /format/);
    reject(Object.values(tree).map((n) => (n.id === note ? { ...n, format: 'html' } : n)), /format/);
  });

  it.each([-1, 1.5, NaN, Infinity, '3'])('rejects size %j', (size) => {
    const { tree, note } = makeTree();
    reject(Object.values(tree).map((n) => (n.id === note ? { ...n, size } : n)), /size/);
  });

  it.each([NaN, -1, Infinity, '2020'])('rejects date %j', (created) => {
    const { tree, note } = makeTree();
    reject(Object.values(tree).map((n) => (n.id === note ? { ...n, created } : n)), /date/);
  });

  it('rejects root or Trash with a parentId, and other items without one', () => {
    const { tree, docs } = makeTree();
    reject(Object.values(tree).map((n) => (n.id === ROOT ? { ...n, parentId: TRASH } : n)), /invalid folder/);
    reject(Object.values(tree).map((n) => (n.id === TRASH ? { ...n, parentId: ROOT } : n)), /invalid folder/);
    reject(Object.values(tree).map((n) => (n.id === docs ? { ...n, parentId: null } : n)), /invalid folder/);
  });

  it('rejects root or Trash as files', () => {
    const { tree } = makeTree();
    reject(Object.values(tree).map((n) => (n.id === ROOT ? { ...n, kind: 'file', format: 'text' } : n)), /must be folders/);
  });

  it.each(['', '..', 'a/b', 'a\u0000', 'x'.repeat(256), 5, ' padded', 'padded ', ' '])('rejects name %j', (name) => {
    const { tree, note } = makeTree();
    reject(Object.values(tree).map((n) => (n.id === note ? { ...n, name } : n)), /invalid name/);
  });

  it('rejects an invalid kind and an invalid trashedFrom', () => {
    const { tree, note } = makeTree();
    reject(Object.values(tree).map((n) => (n.id === note ? { ...n, kind: 'link' } : n)), /kind/);
    reject(Object.values(tree).map((n) => (n.id === note ? { ...n, trashedFrom: '../x' } : n)), /Trash record/);
  });
});

describe('seedTree', () => {
  it('builds Seven HD, Trash, System Folder, Documents and Welcome.txt', () => {
    counter = 0;
    const { tree, welcomeId } = seedTree(T0, nextId, 42);
    expect(Object.values(tree).map((n) => n.name).sort()).toEqual(['Documents', 'Seven HD', 'System Folder', 'Trash', 'Welcome.txt']);
    expect(tree[welcomeId]).toMatchObject({ kind: 'file', format: 'text', size: 42 });
    expect(at(tree, at(tree, welcomeId).parentId!).name).toBe('Documents');
    expect(() => validateTree(Object.values(tree))).not.toThrow();
  });
});

it('MAX_NAME is 255', () => {
  expect(MAX_NAME).toBe(255);
});
