import { ROOT, TRASH, type FsNode, type Tree } from '../../core/filesystem/tree';
import { displayPath, makeSnippet, MAX_QUERY, normalizeQuery, searchTree } from './search';

const node = (id: string, parentId: string | null, name: string, kind: FsNode['kind'] = 'file', format?: FsNode['format'], size = 0): FsNode => ({
  id, parentId, name, kind, format: kind === 'file' ? (format ?? 'text') : undefined, size, created: 0, modified: 0,
});

const enc = (s: string) => new TextEncoder().encode(s);

function makeTree(files: Record<string, Uint8Array>, extra: FsNode[] = []) {
  const nodes: FsNode[] = [
    node(ROOT, null, 'Seven HD', 'folder'),
    node(TRASH, null, 'Trash', 'folder'),
    node('docs', ROOT, 'Documents', 'folder'),
    ...extra,
  ];
  const tree: Tree = Object.fromEntries(nodes.map((n) => [n.id, { ...n, size: files[n.id]?.length ?? n.size }]));
  const reads: string[] = [];
  const read = async (id: string) => {
    reads.push(id);
    const b = files[id];
    if (!b) throw new Error('missing');
    return b;
  };
  return { tree, read, reads };
}

const now = () => Promise.resolve();

describe('searchTree', () => {
  const files = {
    welcome: enc('Welcome to SEVEN OS.\nEverything here is stored locally.'),
    notes: enc('Buy MILK and bread'),
    old: enc('milk in the trash'),
    pic: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]),
  };
  const extra = [
    node('welcome', 'docs', 'Welcome.txt'),
    node('notes', ROOT, 'notes.txt'),
    node('old', TRASH, 'old.txt'),
    node('pic', 'docs', 'milk.png', 'file', 'png'),
    node('milkdir', ROOT, 'Milk Folder', 'folder'),
  ];

  it('finds names case-insensitively, with paths', async () => {
    const { tree, read } = makeTree(files, extra);
    const r = await searchTree(tree, 'WELCOME', read, { pause: now });
    expect(r.matches).toEqual([expect.objectContaining({ id: 'welcome', by: 'name', path: '/Documents/Welcome.txt', inTrash: false })]);
  });

  it('finds plain-text contents case-insensitively, with a snippet', async () => {
    const { tree, read } = makeTree(files, extra);
    const r = await searchTree(tree, 'stored', read, { pause: now });
    expect(r.matches).toHaveLength(1);
    expect(r.matches[0]).toMatchObject({ id: 'welcome', by: 'content' });
    expect(r.matches[0]!.snippet).toEqual({ before: '…SEVEN OS. Everything here is ', match: 'stored', after: ' locally.' });
  });

  it('lists name matches and content matches together, folders included', async () => {
    const { tree, read } = makeTree(files, extra);
    const r = await searchTree(tree, 'milk', read, { pause: now });
    expect(r.matches.map((m) => [m.id, m.by])).toEqual([['pic', 'name'], ['milkdir', 'name'], ['notes', 'content']]);
    expect(r.matches[2]!.snippet?.match).toBe('MILK');
  });

  it('leaves out the Trash unless asked', async () => {
    const { tree, read, reads } = makeTree(files, extra);
    expect((await searchTree(tree, 'trash', read, { pause: now })).matches).toEqual([]);
    expect(reads).not.toContain('old');
    const r = await searchTree(tree, 'trash', read, { pause: now, includeTrash: true });
    expect(r.matches).toEqual([expect.objectContaining({ id: 'old', inTrash: true, path: 'Trash/old.txt', by: 'content' })]);
  });

  it('never matches Seven HD or the Trash themselves', async () => {
    const { tree, read } = makeTree(files, extra);
    expect((await searchTree(tree, 'seven hd', read, { pause: now, includeTrash: true })).matches).toEqual([]);
    expect((await searchTree(tree, 'Trash', read, { pause: now, includeTrash: true })).matches.map((m) => m.id)).toEqual(['old']);
  });

  it('reads only text files, so binary contents are skipped', async () => {
    const { tree, read, reads } = makeTree(files, extra);
    await searchTree(tree, 'PNG', read, { pause: now });
    expect(reads).not.toContain('pic');
  });

  it('skips files that are not valid UTF-8 or cannot be read', async () => {
    const bad = { bad: new Uint8Array([0x7a, 0x7a, 0xff, 0x7a]), ...files };
    const { tree, read } = makeTree(bad, [...extra, node('bad', ROOT, 'bad.txt'), node('gone', ROOT, 'gone.txt')]);
    expect((await searchTree(tree, 'zz', read, { pause: now })).matches).toEqual([]);
    expect((await searchTree(tree, 'stored', read, { pause: now })).matches.map((m) => m.id)).toEqual(['welcome']);
  });

  it('caps the number of results and says so', async () => {
    const many = Array.from({ length: 10 }, (_, i) => node(`f${i}`, ROOT, `match ${i}`, 'folder'));
    const { tree, read } = makeTree({}, many);
    const r = await searchTree(tree, 'match', read, { pause: now, maxResults: 4 });
    expect(r.matches).toHaveLength(4);
    expect(r.tooManyResults).toBe(true);
    const exact = await searchTree(tree, 'match', read, { pause: now, maxResults: 10 });
    expect(exact.tooManyResults).toBe(false);
  });

  it('caps the bytes read and says so', async () => {
    const big = { a: enc('x'.repeat(60) + 'needle'), b: enc('y'.repeat(60) + 'needle') };
    const { tree, read, reads } = makeTree(big, [node('a', ROOT, 'a.txt'), node('b', ROOT, 'b.txt')]);
    const r = await searchTree(tree, 'needle', read, { pause: now, maxBytes: 100 });
    expect(r.matches.map((m) => m.id)).toEqual(['a']);
    expect(reads).toEqual(['a']);
    expect(r.tooManyBytes).toBe(true);
    expect(r.bytesScanned).toBe(66);
  });

  it('stops when cancelled, between chunks', async () => {
    const many = Array.from({ length: 20 }, (_, i) => node(`f${i}`, ROOT, `item ${String(i).padStart(2, '0')}`, 'folder'));
    const { tree, read } = makeTree({}, many);
    const controller = new AbortController();
    let pauses = 0;
    const r = await searchTree(tree, 'item', read, {
      chunkSize: 5,
      signal: controller.signal,
      pause: async () => {
        if (++pauses === 2) controller.abort();
      },
    });
    expect(r.cancelled).toBe(true);
    expect(r.matches.length).toBeLessThan(20);
  });

  it('returns nothing for an empty, blank or non-string query', async () => {
    const { tree, read, reads } = makeTree(files, extra);
    for (const q of ['', '   ', undefined as unknown as string, 42 as unknown as string]) {
      expect((await searchTree(tree, q, read, { pause: now })).matches).toEqual([]);
    }
    expect(reads).toEqual([]);
  });

  it('treats regular expression characters literally', async () => {
    const { tree, read } = makeTree({ r: enc('price: $5.00 (approx)') }, [node('r', ROOT, 'r.txt')]);
    expect((await searchTree(tree, '$5.00 (', read, { pause: now })).matches).toHaveLength(1);
    expect((await searchTree(tree, '.*', read, { pause: now })).matches).toHaveLength(0);
  });

  it('survives a parent cycle in bad data', async () => {
    const { tree, read } = makeTree({}, [node('x', 'y', 'loop x', 'folder'), node('y', 'x', 'loop y', 'folder')]);
    expect((await searchTree(tree, 'loop', read, { pause: now, includeTrash: true })).matches).toEqual([]);
  });
});

describe('helpers', () => {
  it('normalizeQuery trims and limits length', () => {
    expect(normalizeQuery('  hi  ')).toBe('hi');
    expect(normalizeQuery('a'.repeat(MAX_QUERY + 10))).toHaveLength(MAX_QUERY);
    expect(normalizeQuery(null)).toBe('');
  });

  it('makeSnippet keeps text on one line and marks cut ends', () => {
    const text = 'zero zero zero line one\nline\ttwo has the WORD in it\nline three goes on and on';
    const i = text.indexOf('WORD');
    const s = makeSnippet(text, i, 4);
    expect(s.match).toBe('WORD');
    expect(s.before).toBe('…ero line one line two has the ');
    expect(s.after).toBe(' in it line three goes on and…');
    expect(`${s.before}${s.match}${s.after}`).not.toMatch(/[\n\t]/);
  });

  it('makeSnippet at the very start and end has no ellipses', () => {
    expect(makeSnippet('cat', 0, 3)).toEqual({ before: '', match: 'cat', after: '' });
  });

  it('displayPath shows Trash paths and survives cycles', () => {
    const tree: Tree = {
      [ROOT]: node(ROOT, null, 'Seven HD', 'folder'),
      [TRASH]: node(TRASH, null, 'Trash', 'folder'),
      f: node('f', TRASH, 'Old', 'folder'),
      g: node('g', 'f', 'a.txt'),
      x: node('x', 'y', 'x', 'folder'),
      y: node('y', 'x', 'y', 'folder'),
    };
    expect(displayPath(tree, 'g')).toBe('Trash/Old/a.txt');
    expect(displayPath(tree, 'x')).toBe('');
    expect(displayPath(tree, 'missing')).toBe('');
  });
});
