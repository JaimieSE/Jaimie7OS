import { findChild, MAX_PATH_LENGTH, pathOf, resolvePath, splitParent } from './resolve';
import { ROOT, TRASH, type FsNode, type Tree } from './tree';

const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const DOCS = id(1);
const WELCOME = id(2);
const SYS = id(3);
const NOTES = id(4);
const BINNED = id(5);
const INNER = id(6);

function node(nodeId: string, parentId: string | null, name: string, kind: FsNode['kind'] = 'folder'): FsNode {
  return { id: nodeId, parentId, name, kind, size: 0, created: 0, modified: 0, ...(kind === 'file' ? { format: 'text' as const } : {}) };
}

const tree: Tree = Object.fromEntries(
  [
    node(ROOT, null, 'Seven HD'),
    node(TRASH, null, 'Trash'),
    node(DOCS, ROOT, 'Documents'),
    node(WELCOME, DOCS, 'Welcome.txt', 'file'),
    node(SYS, ROOT, 'System Folder'),
    node(NOTES, DOCS, 'My Notes'),
    node(BINNED, TRASH, 'Old'),
    node(INNER, BINNED, 'Inner'),
  ].map((n) => [n.id, n]),
);

const ok = (input: string, cwd = ROOT) => {
  const r = resolvePath(tree, cwd, input);
  if (!r.ok) throw new Error(`expected ${input} to resolve: ${r.error}`);
  return r.id;
};
const err = (input: string, cwd = ROOT) => {
  const r = resolvePath(tree, cwd, input);
  if (r.ok) throw new Error(`expected ${input} to fail, got ${r.id}`);
  return r.error;
};

describe('resolvePath', () => {
  it('resolves absolute and relative paths', () => {
    expect(ok('/')).toBe(ROOT);
    expect(ok('/Documents')).toBe(DOCS);
    expect(ok('/Documents/Welcome.txt')).toBe(WELCOME);
    expect(ok('Documents/Welcome.txt')).toBe(WELCOME);
    expect(ok('Welcome.txt', DOCS)).toBe(WELCOME);
    expect(ok('My Notes', DOCS)).toBe(NOTES);
    expect(ok('/System Folder/')).toBe(SYS);
  });

  it('handles . and .. without going above Seven HD', () => {
    expect(ok('.', DOCS)).toBe(DOCS);
    expect(ok('..', DOCS)).toBe(ROOT);
    expect(ok('../..', NOTES)).toBe(ROOT);
    expect(ok('../../..', NOTES)).toBe(ROOT);
    expect(ok('/..')).toBe(ROOT);
    expect(ok('/./../Documents')).toBe(DOCS);
    expect(ok('./My Notes/../Welcome.txt', DOCS)).toBe(WELCOME);
    expect(err('/./../x')).toBe('"x" can\'t be found.');
  });

  it('treats repeated slashes as one', () => {
    expect(ok('Documents//Welcome.txt')).toBe(WELCOME);
    expect(ok('//')).toBe(ROOT);
    expect(err('a//b')).toBe('"a" can\'t be found.');
  });

  it('matches exactly first, then ignoring case', () => {
    expect(ok('documents/WELCOME.TXT')).toBe(WELCOME);
    const clash: Tree = { ...tree, [id(9)]: node(id(9), ROOT, 'documents') };
    // Not a valid stored tree (siblings must differ beyond case), but an exact match still wins.
    const r = resolvePath(clash, ROOT, 'documents');
    expect(r).toEqual({ ok: true, id: id(9) });
  });

  it('never reaches into or through the Trash', () => {
    expect(err('Trash')).toBe('"Trash" can\'t be found.');
    expect(err('/Trash/Old')).toBe('"Trash" can\'t be found.');
    expect(err('trash')).toBe('"trash" can\'t be found.');
    expect(err('../Trash')).toBe('"Trash" can\'t be found.');
    expect(err('Old/Inner', BINNED)).toBe('The current folder can\'t be found.');
    expect(err('.', TRASH)).toBe('The current folder can\'t be found.');
    expect(err('..', INNER)).toBe('The current folder can\'t be found.');
    // An absolute path ignores a bad current folder.
    expect(ok('/Documents', TRASH)).toBe(DOCS);
  });

  it('refuses to look inside a file', () => {
    expect(err('Documents/Welcome.txt/x')).toBe('"Welcome.txt" isn\'t a folder.');
    expect(err('.', WELCOME)).toBe('The current folder can\'t be found.');
  });

  it('refuses malformed and hostile input', () => {
    expect(err('')).toBe('A path can\'t be empty.');
    expect(err('\u0000')).toBe('A path can\'t contain control characters.');
    expect(err('Documents\u0007')).toBe('A path can\'t contain control characters.');
    expect(err('a\nb')).toBe('A path can\'t contain control characters.');
    expect(err('x'.repeat(MAX_PATH_LENGTH + 1))).toMatch(/longer than 1024/);
    expect(err('a/'.repeat(65))).toMatch(/more than 64 parts/);
    expect(err('n'.repeat(256))).toMatch(/isn't a valid name/);
    expect(err('/missing/Welcome.txt')).toBe('"missing" can\'t be found.');
    expect(err(TRASH)).toBe('"trash" can\'t be found.');
    expect(err(ROOT)).toBe('"root" can\'t be found.');
    expect(err(DOCS)).toMatch(/can't be found/);
    expect(err('Unknown', 'not-an-id')).toBe('The current folder can\'t be found.');
    expect(resolvePath({}, ROOT, '/')).toEqual({ ok: false, error: 'Seven HD can\'t be found.' });
  });

  it('accepts a path exactly at the limits', () => {
    expect(ok('./'.repeat(32) + 'Documents')).toBe(DOCS);
    expect(err('/' + 'a'.repeat(MAX_PATH_LENGTH - 1))).toMatch(/isn't a valid name/);
  });
});

describe('findChild', () => {
  it('finds items in a folder but never the Trash', () => {
    expect(findChild(tree, ROOT, 'Documents')?.id).toBe(DOCS);
    expect(findChild(tree, DOCS, 'welcome.txt')?.id).toBe(WELCOME);
    expect(findChild(tree, ROOT, 'Trash')).toBeUndefined();
  });
});

describe('pathOf', () => {
  it('builds a path from Seven HD', () => {
    expect(pathOf(tree, ROOT)).toBe('/');
    expect(pathOf(tree, DOCS)).toBe('/Documents');
    expect(pathOf(tree, WELCOME)).toBe('/Documents/Welcome.txt');
  });

  it('returns null for missing items and anything in the Trash', () => {
    expect(pathOf(tree, 'nope')).toBeNull();
    expect(pathOf(tree, TRASH)).toBeNull();
    expect(pathOf(tree, BINNED)).toBeNull();
    expect(pathOf(tree, INNER)).toBeNull();
  });

  it('round-trips through resolvePath', () => {
    for (const n of [ROOT, DOCS, WELCOME, NOTES, SYS]) expect(ok(pathOf(tree, n)!, NOTES)).toBe(n);
  });
});

describe('splitParent', () => {
  it('splits the last name from its folder', () => {
    expect(splitParent('New')).toEqual({ ok: true, parent: '.', name: 'New' });
    expect(splitParent('/New')).toEqual({ ok: true, parent: '/', name: 'New' });
    expect(splitParent('a/b/New')).toEqual({ ok: true, parent: 'a/b', name: 'New' });
    expect(splitParent('/a//New/')).toEqual({ ok: true, parent: '/a', name: 'New' });
    expect(splitParent('../New')).toEqual({ ok: true, parent: '..', name: 'New' });
    expect(splitParent('My Notes')).toEqual({ ok: true, parent: '.', name: 'My Notes' });
  });

  it('refuses names that are not allowed', () => {
    expect(splitParent('/')).toEqual({ ok: false, error: 'Seven HD already exists.' });
    expect(splitParent('a/..')).toMatchObject({ ok: false, error: expect.stringMatching(/reserved/) });
    expect(splitParent('.')).toMatchObject({ ok: false });
    expect(splitParent('')).toEqual({ ok: false, error: 'A path can\'t be empty.' });
    expect(splitParent('a\u0000b')).toMatchObject({ ok: false, error: expect.stringMatching(/control/) });
    expect(splitParent('x'.repeat(256))).toMatchObject({ ok: false, error: expect.stringMatching(/valid name/) });
    expect(splitParent('x'.repeat(2000))).toMatchObject({ ok: false, error: expect.stringMatching(/longer/) });
    expect(splitParent('a/'.repeat(64) + 'b')).toMatchObject({ ok: false, error: expect.stringMatching(/64 parts/) });
  });
});
